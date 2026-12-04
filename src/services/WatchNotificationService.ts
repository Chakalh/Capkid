import type {
  PairedDevice,
  WatchNotificationPayload,
  WatchPlatform,
  WatchPrivacyLevel,
  WatchSdkConfig,
  WatchSdkEnvelope,
} from '../types/capkid';

export function getDefaultSdkForPlatform(platform: WatchPlatform): WatchSdkConfig {
  switch (platform) {
    case 'Garmin':
      return {
        sdkName: 'Garmin Connect IQ Mobile SDK',
        appId: 'a84c2f10-91b4-4d22-a910-capkid000001',
        transport: 'ConnectIQ.sendMessage (AppMessage)',
      };
    case 'Fitbit / Pixel Watch':
      return {
        sdkName: 'Fitbit Companion Messaging API',
        appId: 'com.capkid.fitbit.companion',
        transport: 'messaging.peerSocket.send()',
      };
    case 'watchOS':
      return {
        sdkName: 'WatchConnectivity + APNs',
        appId: 'com.capkid.watchapp',
        transport: 'WCSession.transferUserInfo',
      };
    case 'Wear OS':
      return {
        sdkName: 'Wearable DataLayer SDK',
        appId: 'com.capkid.wear',
        transport: 'MessageClient.sendMessage(/capkid/notify)',
      };
    case 'Montre Enfant 4G/GPS':
      return {
        sdkName: 'Passerelle 4G/GPS MQTT',
        appId: 'capkid-4g-watch-v1',
        transport: 'MQTT QoS1 capkid/watch/alert',
      };
    case 'Wi-Fi CapKid':
      return {
        sdkName: 'Wi-Fi Local HTTP/mDNS',
        appId: 'capkid-timer.local',
        transport: 'Wi-Fi LAN (HTTP/WebSocket)',
      };
    default:
      return {
        sdkName: 'GATT BLE nRF52840',
        appId: '6e400101-b5a3-f393-e0a9-e50e24dcca9e',
        transport: 'BLE GATT Write',
      };
  }
}

export const WatchNotificationService = {
  getDefaultSdkForPlatform,

  formatForPrivacy(
    title: string,
    body: string,
    privacy: WatchPrivacyLevel,
  ): string {
    switch (privacy) {
      case 'complet':
        return `${title} — ${body}`;
      case 'discret':
        return title;
      case 'prive':
        return 'Rappel CapKid au poignet';
    }
  },

  buildSdkEnvelope(
    device: PairedDevice,
    formattedText: string,
    privacy: WatchPrivacyLevel,
  ): WatchSdkEnvelope {
    const sdk = device.sdkConfig ?? getDefaultSdkForPlatform(device.platform);
    const ts = new Date().toISOString();

    let payload: Record<string, unknown>;
    if (device.platform === 'Garmin') {
      payload = {
        iqAppId: sdk.appId,
        method: 'Communications.transmit',
        data: { cmd: 'CAPKID_NOTIFY', msg: formattedText, privacy, vibMs: 350 },
      };
    } else if (device.platform === 'Fitbit / Pixel Watch') {
      payload = {
        companionAppId: sdk.appId,
        channel: 'peerSocket',
        frame: { type: 'CAPKID_REMINDER', text: formattedText, privacy, ts },
      };
    } else if (device.platform === 'watchOS') {
      payload = {
        aps: { alert: { title: 'CapKid', body: formattedText }, category: 'CAPKID_ACK' },
        wcSession: { bundleId: sdk.appId, priority: 'high' },
      };
    } else if (device.platform === 'Wear OS') {
      payload = {
        path: '/capkid/notify',
        packageName: sdk.appId,
        data: { text: formattedText, privacy, actionable: true },
      };
    } else {
      payload = {
        gateway: sdk.appId,
        topic: 'capkid/watch/alert',
        message: formattedText,
      };
    }

    return {
      deviceName: device.name,
      platform: device.platform,
      sdkName: sdk.sdkName,
      transport: sdk.transport,
      payloadJson: JSON.stringify(payload),
    };
  },

  buildWatchRelayPayload(
    title: string,
    body: string,
    privacy: WatchPrivacyLevel,
    devices: PairedDevice[],
  ): WatchNotificationPayload {
    const activeWatches = devices.filter(
      (d) => d.connected && d.platform !== 'BLE CapKid',
    );
    const formattedWatchText = this.formatForPrivacy(title, body, privacy);
    const targetWatches = activeWatches.map((d) => `${d.name} (${d.platform})`);
    const sdkEnvelopes = activeWatches.map((d) =>
      this.buildSdkEnvelope(d, formattedWatchText, privacy),
    );

    return {
      title,
      body,
      formattedWatchText,
      privacyLevel: privacy,
      targetWatches: targetWatches.length > 0 ? targetWatches : ['Aucune montre connectée'],
      sdkEnvelopes,
      timestamp: new Date().toTimeString().slice(0, 8),
    };
  },
};
