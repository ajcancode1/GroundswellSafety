export type ProfileRoute =
  | 'Main'
  | 'EditProfile'
  | 'NotificationSettings'
  | 'MySavedSpots'
  | 'MyReports'
  | 'About'
  | 'TermsOfService'
  | 'PrivacyPolicy'
  | 'Auth';

export interface ProfileNavigation {
  navigate: (route: ProfileRoute) => void;
  goBack: () => void;
}
