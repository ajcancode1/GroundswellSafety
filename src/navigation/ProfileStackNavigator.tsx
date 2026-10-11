import React, { useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { ProfileRoute, ProfileNavigation } from '../types/navigation';
import ProfileScreen from '../screens/ProfileScreen';
import AuthScreen from '../screens/AuthScreen';
import AuthSuccessScreen from '../screens/AuthSuccessScreen';
import EditProfileScreen from '../screens/profile/EditProfileScreen';
import NotificationSettingsScreen from '../screens/profile/NotificationSettingsScreen';
import MySavedSpotsScreen from '../screens/profile/MySavedSpotsScreen';
import MyReportsScreen from '../screens/profile/MyReportsScreen';
import BlockedUsersScreen from '../screens/profile/BlockedUsersScreen';
import AboutGroundswellScreen from '../screens/profile/AboutGroundswellScreen';
import CommunityGuidelinesScreen from '../screens/profile/CommunityGuidelinesScreen';
import TermsOfServiceScreen from '../screens/profile/TermsOfServiceScreen';
import PrivacyPolicyScreen from '../screens/profile/PrivacyPolicyScreen';

export default function ProfileStackNavigator() {
  const tabNav = useNavigation<any>();
  const [stack, setStack] = useState<ProfileRoute[]>(['Main']);
  const current = stack[stack.length - 1];

  const navigation: ProfileNavigation = {
    navigate: (route) => setStack((prev) => [...prev, route]),
    goBack: () => setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev)),
  };

  switch (current) {
    case 'Auth':
      return <AuthScreen navigation={navigation} onSignInSuccess={() => tabNav.navigate('Explore')} />;
    case 'AuthSuccess':
      return (
        <AuthSuccessScreen
          navigation={navigation}
          onContinue={() => tabNav.navigate('Explore')}
        />
      );
    case 'EditProfile':
      return <EditProfileScreen navigation={navigation} />;
    case 'NotificationSettings':
      return <NotificationSettingsScreen navigation={navigation} />;
    case 'MySavedSpots':
      return <MySavedSpotsScreen navigation={navigation} />;
    case 'MyReports':
      return <MyReportsScreen navigation={navigation} />;
    case 'BlockedUsers':
      return <BlockedUsersScreen navigation={navigation} />;
    case 'About':
      return <AboutGroundswellScreen navigation={navigation} />;
    case 'CommunityGuidelines':
      return <CommunityGuidelinesScreen navigation={navigation} />;
    case 'TermsOfService':
      return <TermsOfServiceScreen navigation={navigation} />;
    case 'PrivacyPolicy':
      return <PrivacyPolicyScreen navigation={navigation} />;
    default:
      return <ProfileScreen navigation={navigation} />;
  }
}
