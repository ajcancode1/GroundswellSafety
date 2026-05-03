import React from 'react';
import { TouchableOpacity, Text, StyleSheet } from 'react-native';
import { colors } from '../theme/colors';

interface FloatingReportButtonProps {
  onPress: () => void;
}

export default function FloatingReportButton({ onPress }: FloatingReportButtonProps) {
  return (
    <TouchableOpacity style={styles.button} onPress={onPress} activeOpacity={0.85}>
      <Text style={styles.icon}>＋</Text>
      <Text style={styles.label}>Drop a Report</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    bottom: 24,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.accent,
    borderRadius: 30,
    paddingHorizontal: 22,
    paddingVertical: 14,
    shadowColor: colors.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 8,
  },
  icon: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '300',
    marginRight: 8,
    lineHeight: 22,
  },
  label: {
    color: '#fff',
    fontSize: 14,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 0.3,
  },
});
