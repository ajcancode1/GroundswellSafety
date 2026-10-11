import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { colors } from '../theme/colors';

import ExploreScreen from '../screens/ExploreScreen';
import AlertsScreen from '../screens/AlertsScreen';
import CommunityScreen from '../screens/CommunityScreen';
import ProfileStackNavigator from './ProfileStackNavigator';
import ChooseUsernameModal from '../components/ChooseUsernameModal';

const Tab = createBottomTabNavigator();

interface TabIconProps {
  emoji: string;
  label: string;
  focused: boolean;
}

function TabIcon({ emoji, label, focused }: TabIconProps) {
  return (
    <View style={tabStyles.iconContainer}>
      <Text style={tabStyles.emoji}>{emoji}</Text>
      <Text style={[tabStyles.label, focused && tabStyles.labelActive]}>{label}</Text>
    </View>
  );
}

const tabStyles = StyleSheet.create({
  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 6,
  },
  emoji: {
    fontSize: 20,
  },
  label: {
    fontSize: 10,
    fontFamily: 'DMSans_400Regular',
    color: colors.tabBarInactive,
    marginTop: 2,
  },
  labelActive: {
    color: colors.tabBarActive,
    fontFamily: 'DMSans_700Bold',
  },
});

export default function AppNavigator() {
  return (
    <NavigationContainer>
      <ChooseUsernameModal />
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarStyle: {
            backgroundColor: colors.tabBar,
            borderTopColor: colors.border,
            borderTopWidth: 1,
            height: 70,
            paddingBottom: 10,
          },
          tabBarShowLabel: false,
        }}
      >
        <Tab.Screen
          name="Explore"
          component={ExploreScreen}
          options={{
            tabBarIcon: ({ focused }) => (
              <TabIcon emoji="🗺️" label="Explore" focused={focused} />
            ),
          }}
        />
        <Tab.Screen
          name="Alerts"
          component={AlertsScreen}
          options={{
            tabBarIcon: ({ focused }) => (
              <TabIcon emoji="🔔" label="Alerts" focused={focused} />
            ),
          }}
        />
        <Tab.Screen
          name="Community"
          component={CommunityScreen}
          options={{
            tabBarIcon: ({ focused }) => (
              <TabIcon emoji="🏆" label="Community" focused={focused} />
            ),
          }}
        />
        <Tab.Screen
          name="Profile"
          component={ProfileStackNavigator}
          options={{
            tabBarIcon: ({ focused }) => (
              <TabIcon emoji="👤" label="Profile" focused={focused} />
            ),
          }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
}
