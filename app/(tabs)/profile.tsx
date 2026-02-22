import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Alert, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import colors from '@/constants/colors';
import { useAuth } from '@/lib/auth-context';

function ProfileStat({ icon, label, value, color }: { icon: string; label: string; value: string; color: string }) {
  return (
    <View style={statStyles.container}>
      <MaterialCommunityIcons name={icon as any} size={22} color={color} />
      <Text style={statStyles.value}>{value}</Text>
      <Text style={statStyles.label}>{label}</Text>
    </View>
  );
}

const statStyles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  value: {
    fontSize: 20,
    fontFamily: 'Inter_700Bold',
    color: '#fff',
  },
  label: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.6)',
  },
});

function SettingItem({ icon, label, onPress, danger }: { icon: string; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [settingStyles.item, pressed && settingStyles.itemPressed]}
    >
      <MaterialCommunityIcons name={icon as any} size={22} color={danger ? colors.error : colors.textSecondary} />
      <Text style={[settingStyles.label, danger && { color: colors.error }]}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
    </Pressable>
  );
}

const settingStyles = StyleSheet.create({
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 14,
  },
  itemPressed: {
    backgroundColor: colors.surfaceSecondary,
  },
  label: {
    flex: 1,
    fontSize: 15,
    fontFamily: 'Inter_400Regular',
    color: colors.text,
  },
});

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { user, updateProfile } = useAuth();
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(user?.fullName || '');
  const [editPhone, setEditPhone] = useState(user?.phone || '');
  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  const handleSave = async () => {
    if (!editName.trim()) {
      Alert.alert('Error', 'Name cannot be empty');
      return;
    }
    await updateProfile({ fullName: editName.trim(), phone: editPhone.trim() });
    setEditing(false);
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingBottom: Platform.OS === 'web' ? 34 + 84 + 20 : 120 }]}
      showsVerticalScrollIndicator={false}
    >
      <LinearGradient
        colors={[colors.primary, colors.primaryLight]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[profileStyles.header, { paddingTop: (insets.top || webTopInset) + 24 }]}
      >
        <View style={profileStyles.avatar}>
          <Ionicons name="person" size={40} color={colors.primary} />
        </View>

        {editing ? (
          <View style={profileStyles.editForm}>
            <TextInput
              style={profileStyles.editInput}
              value={editName}
              onChangeText={setEditName}
              placeholder="Your name"
              placeholderTextColor="rgba(255,255,255,0.5)"
            />
            <TextInput
              style={profileStyles.editInput}
              value={editPhone}
              onChangeText={setEditPhone}
              placeholder="Phone number"
              placeholderTextColor="rgba(255,255,255,0.5)"
              keyboardType="phone-pad"
            />
            <View style={profileStyles.editActions}>
              <Pressable style={profileStyles.cancelBtn} onPress={() => setEditing(false)}>
                <Text style={profileStyles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable style={profileStyles.saveBtn} onPress={handleSave}>
                <Text style={profileStyles.saveText}>Save</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <>
            <Text style={profileStyles.name}>{user?.fullName || 'Citizen'}</Text>
            <Text style={profileStyles.phone}>{user?.phone || ''}</Text>
            <Pressable style={profileStyles.editBadge} onPress={() => setEditing(true)}>
              <MaterialCommunityIcons name="pencil" size={14} color="#fff" />
              <Text style={profileStyles.editText}>Edit Profile</Text>
            </Pressable>
          </>
        )}

        <View style={profileStyles.statsRow}>
          <ProfileStat icon="star-four-points" label="Points" value={String(user?.impactPoints || 0)} color="#FFD700" />
          <View style={profileStyles.divider} />
          <ProfileStat icon="file-document-outline" label="Reports" value={String(user?.totalReports || 0)} color="#fff" />
          <View style={profileStyles.divider} />
          <ProfileStat icon="check-decagram" label="Resolved" value={String(user?.resolvedReports || 0)} color={colors.accentLight} />
        </View>
      </LinearGradient>

      <View style={sectionStyles.section}>
        <Text style={sectionStyles.sectionTitle}>Settings</Text>
        <View style={sectionStyles.card}>
          <SettingItem icon="bell-outline" label="Notifications" onPress={() => Alert.alert('Notifications', 'Push notifications will be available in a future update.')} />
          <View style={sectionStyles.separator} />
          <SettingItem icon="map-marker-outline" label="Default Location" onPress={() => Alert.alert('Location', 'Location preferences will be available in a future update.')} />
          <View style={sectionStyles.separator} />
          <SettingItem icon="shield-check-outline" label="Privacy" onPress={() => Alert.alert('Privacy', 'Your data is stored locally on your device.')} />
        </View>
      </View>

      <View style={sectionStyles.section}>
        <Text style={sectionStyles.sectionTitle}>About</Text>
        <View style={sectionStyles.card}>
          <SettingItem icon="information-outline" label="About CivicSankalp" onPress={() => Alert.alert('CivicSankalp', 'A civic issue reporting platform for Indian citizens. Report issues, track progress, and earn impact points for contributing to your community.')} />
          <View style={sectionStyles.separator} />
          <SettingItem icon="help-circle-outline" label="Help & Support" onPress={() => Alert.alert('Support', 'For help, please reach out to your local municipal office.')} />
          <View style={sectionStyles.separator} />
          <SettingItem icon="star-outline" label="Rate the App" onPress={() => Alert.alert('Thank You', 'Rating feature coming soon!')} />
        </View>
      </View>

      <Text style={styles.version}>CivicSankalp v1.0.0</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
  },
  version: {
    textAlign: 'center',
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: colors.textTertiary,
    marginTop: 24,
    marginBottom: 16,
  },
});

const profileStyles = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    paddingBottom: 28,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    alignItems: 'center',
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  name: {
    fontSize: 22,
    fontFamily: 'Inter_700Bold',
    color: '#fff',
  },
  phone: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.7)',
    marginTop: 4,
  },
  editBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    gap: 6,
    marginTop: 10,
  },
  editText: {
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
    color: '#fff',
  },
  editForm: {
    width: '100%',
    gap: 10,
    marginTop: 8,
  },
  editInput: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#fff',
    fontFamily: 'Inter_400Regular',
  },
  editActions: {
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'center',
    marginTop: 4,
  },
  cancelBtn: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  cancelText: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
  },
  saveBtn: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: colors.accent,
  },
  saveText: {
    color: '#fff',
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
    width: '100%',
  },
  divider: {
    width: 1,
    height: 36,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
});

const sectionStyles = StyleSheet.create({
  section: {
    marginTop: 24,
    paddingHorizontal: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
    color: colors.text,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    overflow: 'hidden',
  },
  separator: {
    height: 1,
    backgroundColor: colors.borderLight,
    marginLeft: 52,
  },
});
