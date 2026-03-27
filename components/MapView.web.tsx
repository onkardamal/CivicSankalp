import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export const Marker = () => null;

/** Stub so native `import { PROVIDER_GOOGLE } from '@/components/MapView'` resolves on web. */
export const PROVIDER_GOOGLE = undefined;

export default function MapView({ children, style }: any) {
  return (
    <View style={[styles.container, style]}>
      <Text style={styles.text}>Map view is not supported on Web.</Text>
      <Text style={styles.subtext}>Please use the mobile app to view the interactive map.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f0f0f0',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    borderRadius: 12,
  },
  text: {
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
    color: '#666',
    textAlign: 'center',
  },
  subtext: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: '#888',
    textAlign: 'center',
    marginTop: 8,
  }
});
