import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  CalendarEvent,
  CapKidPersistedData,
  ChildInboxItem,
  FamilySettings,
  RoutinePeriod,
  RoutineStep,
} from '../types/capkid';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export interface CloudSyncCallbacks {
  onSettingsUpdate: (patch: Partial<FamilySettings>) => void;
  onEventsUpdate: (events: CalendarEvent[]) => void;
  onRoutinesUpdate: (routines: Record<RoutinePeriod, RoutineStep[]>) => void;
  onInboxUpdate: (inbox: ChildInboxItem[]) => void;
  onLog: (msg: string) => void;
}

export class FirestoreSyncManager {
  private unsubs: Unsubscribe[] = [];
  private activeFamilyId: string | null = null;

  async ensureFamilyWorkspace(
    familyId: string,
    data: CapKidPersistedData,
  ): Promise<boolean> {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return false;

    const cleanFamilyId = familyId.replace(/[^a-zA-Z0-9_-]/g, '-');
    const famRef = doc(db, 'families', cleanFamilyId);
    const famPath = `families/${cleanFamilyId}`;

    try {
      const snap = await getDoc(famRef);
      if (!snap.exists()) {
        await setDoc(famRef, {
          familyId: cleanFamilyId,
          ownerUid: user.uid,
          authorizedUids: [user.uid],
          familyMode: data.settings.familyMode,
          custodyParent: data.settings.custodyParent,
          schoolZone: data.settings.schoolZone,
          watchPrivacy: data.settings.watchPrivacy,
          updatedAt: new Date().toISOString(),
        });
        await this.pushAllLocalData(cleanFamilyId, data);
      } else {
        const existing = snap.data() as { authorizedUids?: string[]; ownerUid?: string };
        const currentUids = existing.authorizedUids ?? [];
        if (!currentUids.includes(user.uid) && currentUids.length < 4) {
          await setDoc(
            famRef,
            {
              authorizedUids: [...currentUids, user.uid],
              updatedAt: new Date().toISOString(),
            },
            { merge: true },
          );
        }
      }
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, famPath);
    }
  }

  subscribe(familyId: string, callbacks: CloudSyncCallbacks): void {
    this.unsubscribe();
    const user = auth.currentUser;
    if (!user) return;

    const cleanFamilyId = familyId.replace(/[^a-zA-Z0-9_-]/g, '-');
    this.activeFamilyId = cleanFamilyId;

    const famPath = `families/${cleanFamilyId}`;
    this.unsubs.push(
      onSnapshot(
        doc(db, 'families', cleanFamilyId),
        (snap) => {
          if (!snap.exists()) return;
          const d = snap.data() as Partial<FamilySettings>;
          callbacks.onSettingsUpdate({
            familyMode: d.familyMode,
            custodyParent: d.custodyParent,
            schoolZone: d.schoolZone,
            watchPrivacy: d.watchPrivacy,
          });
        },
        (error) => handleFirestoreError(error, OperationType.GET, famPath),
      ),
    );

    const eventsPath = `families/${cleanFamilyId}/events`;
    this.unsubs.push(
      onSnapshot(
        query(collection(db, 'families', cleanFamilyId, 'events'), where('authorizedUids', 'array-contains', user.uid)),
        (snap) => {
          const items = snap.docs.map((d) => {
            const raw = d.data() as CalendarEvent;
            return {
              id: raw.id,
              title: raw.title,
              date: raw.date,
              time: raw.time,
              vibSignature: raw.vibSignature,
              createdBy: raw.createdBy,
            };
          });
          if (items.length > 0) {
            callbacks.onEventsUpdate(
              items.sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)),
            );
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, eventsPath),
      ),
    );

    const routinesPath = `families/${cleanFamilyId}/routines`;
    this.unsubs.push(
      onSnapshot(
        query(collection(db, 'families', cleanFamilyId, 'routines'), where('authorizedUids', 'array-contains', user.uid)),
        (snap) => {
          const steps = snap.docs.map((d) => d.data() as RoutineStep);
          if (steps.length > 0) {
            const grouped: Record<RoutinePeriod, RoutineStep[]> = {
              matin: [],
              apres_ecole: [],
              soir: [],
            };
            steps.forEach((st) => {
              grouped[st.period]?.push(st);
            });
            (['matin', 'apres_ecole', 'soir'] as const).forEach((p) => {
              grouped[p].sort((a, b) => a.order - b.order);
            });
            callbacks.onRoutinesUpdate(grouped);
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, routinesPath),
      ),
    );

    const inboxPath = `families/${cleanFamilyId}/inbox`;
    this.unsubs.push(
      onSnapshot(
        query(collection(db, 'families', cleanFamilyId, 'inbox'), where('authorizedUids', 'array-contains', user.uid)),
        (snap) => {
          const items = snap.docs.map((d) => d.data() as ChildInboxItem);
          if (items.length > 0) {
            callbacks.onInboxUpdate(items);
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, inboxPath),
      ),
    );

    callbacks.onLog(`Synchronisation Cloud Firestore active (famille ${cleanFamilyId})`);
  }

  unsubscribe(): void {
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.activeFamilyId = null;
  }

  async pushAllLocalData(familyId: string, data: CapKidPersistedData): Promise<void> {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return;
    const cleanFamilyId = familyId.replace(/[^a-zA-Z0-9_-]/g, '-');

    const tasks: Promise<void>[] = [];
    data.events.forEach((ev) => {
      tasks.push(this.upsertEvent(cleanFamilyId, ev));
    });
    Object.values(data.routines)
      .flat()
      .forEach((st) => {
        tasks.push(this.upsertRoutineStep(cleanFamilyId, st));
      });
    data.inbox.forEach((item) => {
      tasks.push(this.upsertInboxItem(cleanFamilyId, item));
    });
    await Promise.all(tasks);
  }

  async updateSettings(familyId: string, settings: FamilySettings): Promise<void> {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return;
    const cleanFamilyId = familyId.replace(/[^a-zA-Z0-9_-]/g, '-');
    const path = `families/${cleanFamilyId}`;
    try {
      await setDoc(
        doc(db, 'families', cleanFamilyId),
        {
          familyMode: settings.familyMode,
          custodyParent: settings.custodyParent,
          schoolZone: settings.schoolZone,
          watchPrivacy: settings.watchPrivacy,
          updatedAt: new Date().toISOString(),
        },
        { merge: true },
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async upsertEvent(familyId: string, ev: CalendarEvent): Promise<void> {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return;
    const cleanFamilyId = familyId.replace(/[^a-zA-Z0-9_-]/g, '-');
    const path = `families/${cleanFamilyId}/events/${ev.id}`;
    try {
      await setDoc(
        doc(db, 'families', cleanFamilyId, 'events', ev.id),
        {
          id: ev.id,
          ownerUid: user.uid,
          authorizedUids: [user.uid],
          title: ev.title.slice(0, 120),
          date: ev.date.slice(0, 20),
          time: ev.time.slice(0, 10),
          vibSignature: ev.vibSignature,
          createdBy: (ev.createdBy || 'Parent').slice(0, 40),
        },
        { merge: true },
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async removeEvent(familyId: string, eventId: string): Promise<void> {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return;
    const cleanFamilyId = familyId.replace(/[^a-zA-Z0-9_-]/g, '-');
    const path = `families/${cleanFamilyId}/events/${eventId}`;
    try {
      await deleteDoc(doc(db, 'families', cleanFamilyId, 'events', eventId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  async upsertRoutineStep(familyId: string, step: RoutineStep): Promise<void> {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return;
    const cleanFamilyId = familyId.replace(/[^a-zA-Z0-9_-]/g, '-');
    const path = `families/${cleanFamilyId}/routines/${step.id}`;
    try {
      await setDoc(
        doc(db, 'families', cleanFamilyId, 'routines', step.id),
        {
          id: step.id,
          ownerUid: user.uid,
          authorizedUids: [user.uid],
          period: step.period,
          title: step.title.slice(0, 120),
          targetTime: step.targetTime.slice(0, 10),
          durationMinutes: Math.max(1, Math.min(180, Math.round(step.durationMinutes))),
          done: step.done,
          order: Math.max(0, Math.min(200, Math.round(step.order))),
        },
        { merge: true },
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async removeRoutineStep(familyId: string, stepId: string): Promise<void> {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return;
    const cleanFamilyId = familyId.replace(/[^a-zA-Z0-9_-]/g, '-');
    const path = `families/${cleanFamilyId}/routines/${stepId}`;
    try {
      await deleteDoc(doc(db, 'families', cleanFamilyId, 'routines', stepId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  async upsertInboxItem(familyId: string, item: ChildInboxItem): Promise<void> {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return;
    const cleanFamilyId = familyId.replace(/[^a-zA-Z0-9_-]/g, '-');
    const path = `families/${cleanFamilyId}/inbox/${item.id}`;
    try {
      const payload: Record<string, unknown> = {
        id: item.id,
        ownerUid: user.uid,
        authorizedUids: [user.uid],
        type: item.type,
        text: item.text.slice(0, 500),
        timestamp: item.timestamp.slice(0, 20),
        read: item.read,
      };
      if (item.fileName) payload.fileName = item.fileName.slice(0, 160);
      if (item.fileSize) payload.fileSize = item.fileSize.slice(0, 32);

      await setDoc(doc(db, 'families', cleanFamilyId, 'inbox', item.id), payload, { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  getActiveFamilyId(): string | null {
    return this.activeFamilyId;
  }
}

export const firestoreSync = new FirestoreSyncManager();
