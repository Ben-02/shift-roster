import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/hooks/useAuth';

/** Account and sign out. Nothing else in v1 (BUILD_PLAN screen 6). */
export default function Settings() {
  const { session, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const [signingOut, setSigningOut] = useState(false);

  if (!session) {
    return <Redirect href="/login" />;
  }

  async function onSignOut() {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <View style={styles.flex}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity
          style={styles.back}
          onPress={() => {
            // Deep-linking straight here on the web build leaves no history
            // entry to pop.
            if (router.canGoBack()) router.back();
            else router.replace('/roster');
          }}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Account</Text>
        <View style={styles.back} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 32 },
        ]}
      >
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Signed in as</Text>
          <Text style={styles.value}>{session.user.email ?? 'unknown user'}</Text>
        </View>

        <TouchableOpacity
          style={styles.signOut}
          onPress={onSignOut}
          disabled={signingOut}
          accessibilityRole="button"
        >
          {signingOut ? (
            <ActivityIndicator color="#C0261C" />
          ) : (
            <Text style={styles.signOutText}>Sign out</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#fff' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  back: { paddingVertical: 8, paddingRight: 8, minWidth: 72 },
  backText: { fontSize: 17, color: '#208AEF' },
  title: { fontSize: 20, fontWeight: '700', color: '#111' },
  content: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 16,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  card: {
    borderWidth: 1,
    borderColor: '#EEE',
    borderRadius: 12,
    padding: 16,
    gap: 6,
  },
  cardTitle: { fontSize: 13, fontWeight: '700', color: '#888', letterSpacing: 0.5 },
  value: { fontSize: 16, color: '#111' },
  signOut: {
    height: 52,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#C0261C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutText: { color: '#C0261C', fontSize: 16, fontWeight: '600' },
});
