import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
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
import { buildPersonalFamilyId } from './FirebaseAuthService';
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
  private authorizedUids: string[] = [];
  private knownEventIds = new Set<string>();
  private knownRoutineIds = new Set<string>();
  private knownInboxIds = new Set<string>();

  resolveFamilyId(familyId: string, uid: string): string {
    const clean = familyId.trim().replace(/[^a-zA-Z0-9_-]/g, '-');
    if (!clean || clean === 'famille-capkid-demo') {
      return buildPersonalFamilyId(uid);
    }
    return clean.slice(0, 128);
  }

  private getEffectiveAuthorizedUids(uid: string): string[] {
    if (this.authorizedUids.length === 0) return [uid];
    if (this.authorizedUids.includes(uid)) return this.authorizedUids.slice(0, 4);
    return [...this.authorizedUids, uid].slice(0, 4);
  }

  async ensureFamilyWorkspace(
    familyId: string,
    data: CapKidPersistedData,
  ): Promise<{ ok: boolean; resolvedFamilyId: string }> {
    const user = auth?.currentUser;
    if (!db || !user || !user.emailVerified) {
      return { ok: false, resolvedFamilyId: familyId };
    }

    const cleanFamilyId = this.resolveFamilyId(familyId, user.uid);
    const famRef = doc(db, 'families', cleanFamilyId);
    const famPath = `families/${cleanFamilyId}`;

    let snap;
    try {
      snap = await getDoc(famRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, famPath);
    }

    if (!snap.exists()) {
      try {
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
        this.authorizedUids = [user.uid];
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, famPath);
      }
      await this.pushAllLocalData(cleanFamilyId, data);
    } else {
      const existing = snap.data() as { authorizedUids?: string[] };
      this.authorizedUids = existing.authorizedUids?.length ? existing.authorizedUids : [user.uid];
    }

    return { ok: true, resolvedFamilyId: cleanFamilyId };
  }

  subscribe(familyId: string, callbacks: CloudSyncCallbacks): void {
    this.unsubscribe();
    const user = auth?.currentUser;
    if (!db || !user) return;

    const cleanFamilyId = this.resolveFamilyId(familyId, user.uid);
    this.activeFamilyId = cleanFamilyId;

    const famPath = `families/${cleanFamilyId}`;
    this.unsubs.push(
      onSnapshot(
        doc(db, 'families', cleanFamilyId),
        (snap) => {
          if (!snap.exists()) return;
          const d = snap.data() as Partial<FamilySettings> & { authorizedUids?: string[] };
          if (d.authorizedUids?.length) {
            this.authorizedUids = d.authorizedUids;
          }
          callbacks.onSettingsUpdate({
            familyId: cleanFamilyId,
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
          this.knownEventIds = new Set(snap.docs.map((d) => d.id));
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
          this.knownRoutineIds = new Set(snap.docs.map((d) => d.id));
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
          this.knownInboxIds = new Set(snap.docs.map((d) => d.id));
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
    this.authorizedUids = [];
    this.knownEventIds.clear();
    this.knownRoutineIds.clear();
    this.knownInboxIds.clear();
  }

  async pushAllLocalData(familyId: string, data: CapKidPersistedData): Promise<void> {
    const user = auth?.currentUser;
    if (!db || !user || !user.emailVerified) return;
    const cleanFamilyId = this.resolveFamilyId(familyId, user.uid);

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
    const user = auth?.currentUser;
    if (!db || !user || !user.emailVerified || !this.activeFamilyId) return;
    const cleanFamilyId = this.resolveFamilyId(familyId, user.uid);
    const path = `families/${cleanFamilyId}`;
    try {
      await updateDoc(doc(db, 'families', cleanFamilyId), {
        familyMode: settings.familyMode,
        custodyParent: settings.custodyParent,
        schoolZone: settings.schoolZone,
        watchPrivacy: settings.watchPrivacy,
        updatedAt: new Date().toISOString(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async upsertEvent(familyId: string, ev: CalendarEvent): Promise<void> {
    const user = auth?.currentUser;
    if (!db || !user || !user.emailVerified) return;
    const cleanFamilyId = this.resolveFamilyId(familyId, user.uid);
    const path = `families/${cleanFamilyId}/events/${ev.id}`;
    const docRef = doc(db, 'families', cleanFamilyId, 'events', ev.id);
    const authorizedUids = this.getEffectiveAuthorizedUids(user.uid);
    try {
      if (this.knownEventIds.has(ev.id)) {
        await updateDoc(docRef, {
          title: ev.title.slice(0, 120),
          date: ev.date.slice(0, 20),
          time: ev.time.slice(0, 10),
          vibSignature: ev.vibSignature,
          authorizedUids,
        });
      } else {
        await setDoc(docRef, {
          id: ev.id,
          ownerUid: user.uid,
          authorizedUids,
          title: ev.title.slice(0, 120),
          date: ev.date.slice(0, 20),
          time: ev.time.slice(0, 10),
          vibSignature: ev.vibSignature,
          createdBy: (ev.createdBy || 'Parent').slice(0, 40),
        });
        this.knownEventIds.add(ev.id);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async removeEvent(familyId: string, eventId: string): Promise<void> {
    const user = auth?.currentUser;
    if (!db || !user || !user.emailVerified) return;
    const cleanFamilyId = this.resolveFamilyId(familyId, user.uid);
    const path = `families/${cleanFamilyId}/events/${eventId}`;
    try {
      await deleteDoc(doc(db, 'families', cleanFamilyId, 'events', eventId));
      this.knownEventIds.delete(eventId);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  async upsertRoutineStep(familyId: string, step: RoutineStep): Promise<void> {
    const user = auth?.currentUser;
    if (!db || !user || !user.emailVerified) return;
    const cleanFamilyId = this.resolveFamilyId(familyId, user.uid);
    const path = `families/${cleanFamilyId}/routines/${step.id}`;
    const docRef = doc(db, 'families', cleanFamilyId, 'routines', step.id);
    const authorizedUids = this.getEffectiveAuthorizedUids(user.uid);
    try {
      if (this.knownRoutineIds.has(step.id)) {
        const updatePayload: Record<string, unknown> = {
          period: step.period,
          title: step.title.slice(0, 120),
          targetTime: step.targetTime.slice(0, 10),
          durationMinutes: Math.max(1, Math.min(180, Math.round(step.durationMinutes))),
          done: step.done,
          order: Math.max(0, Math.min(200, Math.round(step.order))),
          authorizedUids,
        };
        if (step.kidId) {
          updatePayload.kidId = step.kidId.slice(0, 128);
        }
        await updateDoc(docRef, updatePayload);
      } else {
        const createPayload: Record<string, unknown> = {
          id: step.id,
          ownerUid: user.uid,
          authorizedUids,
          period: step.period,
          title: step.title.slice(0, 120),
          targetTime: step.targetTime.slice(0, 10),
          durationMinutes: Math.max(1, Math.min(180, Math.round(step.durationMinutes))),
          done: step.done,
          order: Math.max(0, Math.min(200, Math.round(step.order))),
        };
        if (step.kidId) {
          createPayload.kidId = step.kidId.slice(0, 128);
        }
        await setDoc(docRef, createPayload);
        this.knownRoutineIds.add(step.id);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async removeRoutineStep(familyId: string, stepId: string): Promise<void> {
    const user = auth?.currentUser;
    if (!db || !user || !user.emailVerified) return;
    const cleanFamilyId = this.resolveFamilyId(familyId, user.uid);
    const path = `families/${cleanFamilyId}/routines/${stepId}`;
    try {
      await deleteDoc(doc(db, 'families', cleanFamilyId, 'routines', stepId));
      this.knownRoutineIds.delete(stepId);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  async upsertInboxItem(familyId: string, item: ChildInboxItem): Promise<void> {
    const user = auth?.currentUser;
    if (!db || !user || !user.emailVerified) return;
    const cleanFamilyId = this.resolveFamilyId(familyId, user.uid);
    const path = `families/${cleanFamilyId}/inbox/${item.id}`;
    const docRef = doc(db, 'families', cleanFamilyId, 'inbox', item.id);
    const authorizedUids = this.getEffectiveAuthorizedUids(user.uid);
    try {
      if (this.knownInboxIds.has(item.id)) {
        const updatePayload: Record<string, unknown> = {
          read: item.read,
          text: item.text.slice(0, 500),
        };
        if (item.kidId) updatePayload.kidId = item.kidId.slice(0, 128);
        if (item.fileName) updatePayload.fileName = item.fileName.slice(0, 160);
        await updateDoc(docRef, updatePayload);
      } else {
        const payload: Record<string, unknown> = {
          id: item.id,
          ownerUid: user.uid,
          authorizedUids,
          type: item.type,
          text: item.text.slice(0, 500),
          timestamp: item.timestamp.slice(0, 20),
          read: item.read,
        };
        if (item.kidId) payload.kidId = item.kidId.slice(0, 128);
        if (item.fileName) payload.fileName = item.fileName.slice(0, 160);
        if (item.fileSize) payload.fileSize = item.fileSize.slice(0, 32);
        if (item.vaultDocId) payload.vaultDocId = item.vaultDocId.slice(0, 128);
        if (item.mimeType) payload.mimeType = item.mimeType.slice(0, 80);

        await setDoc(docRef, payload);
        this.knownInboxIds.add(item.id);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async removeInboxItem(familyId: string, itemId: string): Promise<void> {
    const user = auth?.currentUser;
    if (!db || !user || !user.emailVerified) return;
    const cleanFamilyId = this.resolveFamilyId(familyId, user.uid);
    const path = `families/${cleanFamilyId}/inbox/${itemId}`;
    try {
      await deleteDoc(doc(db, 'families', cleanFamilyId, 'inbox', itemId));
      this.knownInboxIds.delete(itemId);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  async deleteFamilyCloudData(familyId: string): Promise<void> {
    const user = auth?.currentUser;
    if (!db || !user) return;
    const cleanFamilyId = this.resolveFamilyId(familyId, user.uid);
    this.unsubscribe();

    const subcollections = ['events', 'routines', 'inbox'] as const;
    for (const sub of subcollections) {
      try {
        const snap = await getDocs(
          query(
            collection(db, 'families', cleanFamilyId, sub),
            where('authorizedUids', 'array-contains', user.uid),
          ),
        );
        await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
      } catch {
        // Continue deleting remaining collections/records for RGPD erasure
      }
    }

    try {
      await deleteDoc(doc(db, 'families', cleanFamilyId));
    } catch {
      // Ignore if family doc already removed or absent
    }
    try {
      await deleteDoc(doc(db, 'users', user.uid));
    } catch {
      // Ignore if user doc absent
    }
  }

  getActiveFamilyId(): string | null {
    return this.activeFamilyId;
  }
}

export const firestoreSync = new FirestoreSyncManager();
