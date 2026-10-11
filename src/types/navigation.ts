export type ProfileRoute =
  | 'Main'
  | 'EditProfile'
  | 'NotificationSettings'
  | 'MySavedSpots'
  | 'MyReports'
  | 'BlockedUsers'
  | 'About'
  | 'CommunityGuidelines'
  | 'TermsOfService'
  | 'PrivacyPolicy'
  | 'Auth'
  | 'AuthSuccess';

export interface ProfileNavigation {
  navigate: (route: ProfileRoute) => void;
  goBack: () => void;
}
