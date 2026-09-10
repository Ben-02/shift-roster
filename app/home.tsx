import { Link, Redirect } from 'expo-router';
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
import { useBranches } from '@/hooks/useBranches';

/**
 * Placeholder home for M1. Confirms the auth flow (shows the signed-in user,
 * signs out) and end-to-end DB connectivity (lists seeded branches). The real
 * roster grid arrives in M3.
 */
export default function Home() {
  const { session, configured, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const [signingOut, setSigningOut] = useState(false);
  const { branches, loading, error } = useBranches(configured);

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
    <ScrollView
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 },
      ]}
    >
      <Text style={styles.title}>Shift Roster</Text>
      <Text style={styles.subtitle}>
        Signed in as {session.user.email ?? 'unknown user'}
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Branches</Text>
        {!configured ? (
          <Text style={styles.muted}>Supabase not configured.</Text>
        ) : loading ? (
          <ActivityIndicator color="#208AEF" />
        ) : error ? (
          <Text style={styles.error}>{error}</Text>
        ) : branches.length === 0 ? (
          <Text style={styles.muted}>No branches seeded yet.</Text>
        ) : (
          branches.map((b) => (
            <Text key={b.id} style={styles.branch}>
              • {b.name}
            </Text>
          ))
        )}
      </View>

      <Link href="/staff" asChild>
        <TouchableOpacity style={styles.navButton} accessibilityRole="button">
          <Text style={styles.navButtonText}>Staff</Text>
        </TouchableOpacity>
      </Link>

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
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 24,
    gap: 16,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  title: { fontSize: 26, fontWeight: '700', color: '#111' },
  subtitle: { fontSize: 15, color: '#666' },
  card: {
    borderWidth: 1,
    borderColor: '#EEE',
    borderRadius: 12,
    padding: 16,
    gap: 8,
  },
  cardTitle: { fontSize: 16, fontWeight: '600', color: '#111' },
  branch: { fontSize: 15, color: '#333' },
  muted: { fontSize: 14, color: '#999' },
  error: { fontSize: 14, color: '#C0261C' },
  navButton: {
    height: 52,
    borderRadius: 10,
    backgroundColor: '#208AEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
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
