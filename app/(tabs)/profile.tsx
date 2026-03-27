import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Alert, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import colors from '@/constants/colors';
import { useAuth } from '@/lib/auth-context';
import { registerForPushNotificationsAsync } from '@/lib/push-notifications';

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
  container: { flex: 1, alignItems: 'center', gap: 4 },
  value: { fontSize: 20, fontFamily: 'Inter_700Bold', color: '#fff' },
  label: { fontSize: 11, fontFamily: 'Inter_400Regular', color: 'rgba(255,255,255,0.6)' },
});

function SettingItem({ icon, label, onPress, danger, value }: { icon: string; label: string; onPress: () => void; danger?: boolean; value?: string }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [settingStyles.item, pressed && settingStyles.itemPressed]}
    >
      <MaterialCommunityIcons name={icon as any} size={22} color={danger ? colors.error : colors.textSecondary} />
      <View style={settingStyles.content}>
        <Text style={[settingStyles.label, danger && { color: colors.error }]}>{label}</Text>
        {value ? <Text style={settingStyles.value}>{value}</Text> : null}
      </View>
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
  itemPressed: { backgroundColor: colors.surfaceSecondary },
  content: { flex: 1 },
  label: { fontSize: 15, fontFamily: 'Inter_400Regular', color: colors.text },
  value: { fontSize: 12, fontFamily: 'Inter_400Regular', color: colors.textSecondary, marginTop: 2 },
});

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { user, updateProfile, deleteUserAccount, logout } = useAuth();
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(user?.fullName || '');
  const [editPhone, setEditPhone] = useState(user?.phone || '');
  const [editWard, setEditWard] = useState(user?.wardNumber || '');
  const [phoneConsent, setPhoneConsent] = useState(false);
  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  const handleSave = async () => {
    if (!editName.trim()) {
      Alert.alert('Error', 'Name cannot be empty');
      return;
    }
    if (editPhone.trim().length > 0 && !phoneConsent) {
      Alert.alert('Consent required', 'Please confirm consent to store your phone number, or clear the phone field.');
      return;
    }
    await updateProfile(
      { fullName: editName.trim(), phone: editPhone.trim(), wardNumber: editWard.trim() || undefined },
      editPhone.trim().length > 0 ? phoneConsent : undefined,
    );
    setEditing(false);
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  };

  const handleLogout = () => {
    Alert.alert(
      'Log out',
      'You will return to the welcome screen. Your profile stays on the server; sign in again with the same details to continue.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log out',
          style: 'destructive',
          onPress: async () => {
            try {
              await logout();
            } catch {
              Alert.alert('Error', 'Could not log out. Please try again.');
            }
          },
        },
      ],
    );
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'This will permanently delete your account and all your reports. This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Account',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Are you sure?',
              'All your data including reports, points, and profile information will be permanently deleted.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Yes, Delete Everything',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      await deleteUserAccount();
                    } catch (e) {
                      Alert.alert('Error', 'Failed to delete account. Please try again.');
                    }
                  },
                },
              ]
            );
          },
        },
      ]
    );
  };

  const enableNotifications = async () => {
    const token = await registerForPushNotificationsAsync();
    if (!token) {
      Alert.alert(
        'Notifications not enabled',
        'Permission was denied or push token could not be generated on this device.',
      );
      return;
    }
    await updateProfile({ expoPushToken: token });
    Alert.alert('Notifications enabled', 'You will now receive status update notifications.');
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
            <TextInput
              style={profileStyles.editInput}
              value={editWard}
              onChangeText={setEditWard}
              placeholder="Ward / locality"
              placeholderTextColor="rgba(255,255,255,0.5)"
            />
            {editPhone.trim().length > 0 ? (
              <Pressable
                style={profileStyles.phoneConsentRow}
                onPress={() => setPhoneConsent((p) => !p)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: phoneConsent }}
              >
                <View style={[profileStyles.phoneConsentBox, phoneConsent && profileStyles.phoneConsentBoxOn]}>
                  {phoneConsent ? <MaterialCommunityIcons name="check" size={14} color="#fff" /> : null}
                </View>
                <Text style={profileStyles.phoneConsentText}>
                  I consent to storing this phone number for notifications (see Privacy Policy).
                </Text>
              </Pressable>
            ) : null}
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
            {user?.phone ? <Text style={profileStyles.phone}>{user.phone}</Text> : null}
            {user?.wardNumber ? <Text style={profileStyles.ward}>{user.wardNumber}</Text> : null}
            <Pressable style={profileStyles.editBadge} onPress={() => {
              setEditName(user?.fullName || '');
              setEditPhone(user?.phone || '');
              setEditWard(user?.wardNumber || '');
              setPhoneConsent(!!user?.phone);
              setEditing(true);
            }}>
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
          <SettingItem
            icon="bell-outline"
            label="Notifications"
            value={user?.expoPushToken ? 'Enabled' : 'Disabled'}
            onPress={enableNotifications}
          />
          <View style={sectionStyles.separator} />
          <SettingItem
            icon="shield-check-outline"
            label="Privacy Policy"
            onPress={() => router.push('/privacy' as any)}
          />
          <View style={sectionStyles.separator} />
          <SettingItem
            icon="file-document-outline"
            label="Terms of Service"
            onPress={() => router.push('/terms' as any)}
          />
          <View style={sectionStyles.separator} />
          <SettingItem
            icon="map-marker-outline"
            label="Ward"
            value={user?.wardNumber || 'Not set'}
            onPress={() => {
              setEditWard(user?.wardNumber || '');
              setEditing(true);
            }}
          />
          <View style={sectionStyles.separator} />
          <SettingItem
            icon="logout"
            label="Log out"
            onPress={handleLogout}
          />
        </View>
      </View>

      <View style={sectionStyles.section}>
        <Text style={sectionStyles.sectionTitle}>About</Text>
        <View style={sectionStyles.card}>
          <SettingItem
            icon="information-outline"
            label="About CivicSankalp"
            onPress={() => Alert.alert('CivicSankalp', 'A civic issue reporting platform for Indian citizens. Report issues, track progress, and earn impact points for contributing to your community.\n\nVersion 1.0.0')}
          />
          <View style={sectionStyles.separator} />
          <SettingItem
            icon="help-circle-outline"
            label="Help & Support"
            onPress={() => Alert.alert('Support', 'For help, please contact your local municipal office. For app issues, reach out through the feedback section.')}
          />
        </View>
      </View>

      <View style={sectionStyles.section}>
        <Text style={[sectionStyles.sectionTitle, { color: colors.error }]}>Danger Zone</Text>
        <View style={[sectionStyles.card, sectionStyles.dangerCard]}>
          <SettingItem
            icon="delete-forever-outline"
            label="Delete Account"
            onPress={handleDeleteAccount}
            danger
          />
        </View>
        <Text style={sectionStyles.dangerNote}>
          Deletes your account, all reports, and all personal data permanently.
        </Text>
      </View>

      <Text style={styles.version}>CivicSankalp v1.0.0{'\n'}Data stored in secure cloud database</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1 },
  version: {
    textAlign: 'center',
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: colors.textTertiary,
    marginTop: 24,
    marginBottom: 16,
    lineHeight: 18,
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
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center', justifyContent: 'center', marginBottom: 12,
  },
  name: { fontSize: 22, fontFamily: 'Inter_700Bold', color: '#fff' },
  phone: { fontSize: 14, fontFamily: 'Inter_400Regular', color: 'rgba(255,255,255,0.7)', marginTop: 4 },
  ward: { fontSize: 12, fontFamily: 'Inter_400Regular', color: 'rgba(255,255,255,0.55)', marginTop: 2 },
  editBadge: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 16, gap: 6, marginTop: 10,
  },
  editText: { fontSize: 12, fontFamily: 'Inter_600SemiBold', color: '#fff' },
  editForm: { width: '100%', gap: 10, marginTop: 8 },
  phoneConsentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 4,
    paddingHorizontal: 2,
  },
  phoneConsentBox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  phoneConsentBoxOn: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  phoneConsentText: {
    flex: 1,
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: 'rgba(255,255,255,0.85)',
    lineHeight: 17,
  },
  editInput: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 15, color: '#fff', fontFamily: 'Inter_400Regular',
  },
  editActions: { flexDirection: 'row', gap: 10, justifyContent: 'center', marginTop: 4 },
  cancelBtn: {
    paddingHorizontal: 20, paddingVertical: 8, borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  cancelText: { color: 'rgba(255,255,255,0.8)', fontSize: 14, fontFamily: 'Inter_400Regular' },
  saveBtn: { paddingHorizontal: 20, paddingVertical: 8, borderRadius: 16, backgroundColor: colors.accent },
  saveText: { color: '#fff', fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  statsRow: { flexDirection: 'row', alignItems: 'center', marginTop: 20, width: '100%' },
  divider: { width: 1, height: 36, backgroundColor: 'rgba(255,255,255,0.2)' },
});

const sectionStyles = StyleSheet.create({
  section: { marginTop: 24, paddingHorizontal: 16 },
  sectionTitle: { fontSize: 16, fontFamily: 'Inter_600SemiBold', color: colors.text, marginBottom: 10, paddingHorizontal: 4 },
  card: { backgroundColor: colors.surface, borderRadius: 14, overflow: 'hidden' },
  dangerCard: { borderWidth: 1, borderColor: colors.error + '30' },
  separator: { height: 1, backgroundColor: colors.borderLight, marginLeft: 52 },
  dangerNote: { fontSize: 12, fontFamily: 'Inter_400Regular', color: colors.textTertiary, marginTop: 8, paddingHorizontal: 4, lineHeight: 17 },
});
