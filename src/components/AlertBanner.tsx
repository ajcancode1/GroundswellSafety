import React, { useState } from 'react';
import { Text, StyleSheet, TouchableOpacity } from 'react-native';
import { colors } from '../theme/colors';

interface AlertBannerProps {
  message: string;
  type?: 'warning' | 'danger' | 'info';
}

export default function AlertBanner({ message, type = 'warning' }: AlertBannerProps) {
  const [collapsed, setCollapsed] = useState(false);

  const bgColor = type === 'danger' ? '#7a1a1a' : type === 'info' ? '#0d3a5c' : '#5c3d00';
  const borderColor = type === 'danger' ? '#d64d3a' : type === 'info' ? '#1a7ac8' : '#e6a817';
  const icon = type === 'danger' ? '🚨' : type === 'info' ? 'ℹ️' : '⚠️';

  if (collapsed) {
    return (
      <TouchableOpacity
        style={[styles.strip, { backgroundColor: borderColor }]}
        onPress={() => setCollapsed(false)}
        activeOpacity={0.7}
      />
    );
  }

  return (
    <TouchableOpacity
      style={[styles.container, { backgroundColor: bgColor, borderLeftColor: borderColor }]}
      onPress={() => setCollapsed(true)}
      activeOpacity={0.85}
    >
      <Text style={styles.icon}>{icon}</Text>
      <Text style={styles.message}>{message}</Text>
      <Text style={[styles.chevron, { color: borderColor }]}>▲</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  strip: {
    height: 4,
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 2,
  },
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderLeftWidth: 3,
  },
  icon: {
    fontSize: 14,
    marginRight: 8,
  },
  message: {
    flex: 1,
    color: colors.text,
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
    lineHeight: 18,
  },
  chevron: {
    fontSize: 9,
    marginLeft: 8,
    opacity: 0.7,
  },
});
