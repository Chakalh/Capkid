interface CapKidCapacitorConfig {
  appId: string;
  appName: string;
  webDir: string;
  bundledWebRuntime?: boolean;
  server?: {
    androidScheme?: 'http' | 'https';
    iosScheme?: string;
    cleartext?: boolean;
  };
  ios?: {
    contentInset?: 'automatic' | 'scrollableAxes' | 'never' | 'always';
    preferredContentMode?: 'recommended' | 'mobile' | 'desktop';
    allowsLinkPreview?: boolean;
    backgroundColor?: string;
    limitsNavigationsToAppBoundDomains?: boolean;
  };
  android?: {
    backgroundColor?: string;
    allowMixedContent?: boolean;
  };
}

const config: CapKidCapacitorConfig = {
  appId: 'fr.capkid.app',
  appName: 'CapKid',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
    cleartext: false,
  },
  ios: {
    contentInset: 'automatic',
    preferredContentMode: 'mobile',
    allowsLinkPreview: false,
    backgroundColor: '#0F172A',
  },
  android: {
    backgroundColor: '#0F172A',
    allowMixedContent: false,
  },
};

export default config;
