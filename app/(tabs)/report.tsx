import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TextInput, Pressable, ScrollView, Alert, Platform, ActivityIndicator, KeyboardAvoidingView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { Audio } from 'expo-av';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import colors, { shadows } from '@/constants/colors';
import { IssueCategory } from '@/constants/categories';
import { createReport } from '@/lib/data-store';
import { useAuth } from '@/lib/auth-context';
import { getApiUrl } from '@/lib/query-client';
import CategoryPicker from '@/components/CategoryPicker';

export default function ReportScreen() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { userId, refreshUser } = useAuth();
  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<IssueCategory | null>(null);
  const [imageUris, setImageUris] = useState<string[]>([]);
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [address, setAddress] = useState('');
  const [wardNumber, setWardNumber] = useState('');
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationNotice, setLocationNotice] = useState('');
  const [validatingImage, setValidatingImage] = useState(false);
  const [isAnalyzingImage, setIsAnalyzingImage] = useState(false);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [isEmergency, setIsEmergency] = useState(false);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [titleTouched, setTitleTouched] = useState(false);
  const [descTouched, setDescTouched] = useState(false);

  // Default fallback (hardcoded for now): DYPSEM, Kasaba Bawada, Kolhapur
  const DEFAULT_LOCATION = useCallback(() => ({
    latitude: 16.7321807,
    longitude: 74.2405188,
  }), []);
  const DEFAULT_ADDRESS = useCallback(() =>
    'D Y Patil School of Engineering and Management (DYPSEM), Kasaba Bawada, Kolhapur, Maharashtra, India (default)',
    []);

  function isLikelyInIndia(lat: number, lon: number): boolean {
    // Rough bounding box for India (incl. islands). Good enough to detect emulator default (Mountain View, CA).
    return lat >= 6 && lat <= 37.5 && lon >= 68 && lon <= 97.5;
  }

  async function uriToBase64(uri: string): Promise<{ base64: string; mimeType: string }> {
    if (Platform.OS === 'web') {
      // Compress on web too: resize to max 800px width and re-encode at low JPEG quality.
      return new Promise((resolve, reject) => {
        const img = new window.Image();
        img.onload = () => {
          try {
            const MAX_WIDTH = 800;
            const JPEG_QUALITY = 0.2;
            let { width, height } = img;
            if (width > MAX_WIDTH) {
              height = Math.round(height * (MAX_WIDTH / width));
              width = MAX_WIDTH;
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) { reject(new Error('Canvas context unavailable')); return; }
            ctx.drawImage(img, 0, 0, width, height);
            const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
            const base64 = dataUrl.split(',')[1];
            resolve({ base64, mimeType: 'image/jpeg' });
          } catch (e) {
            reject(e);
          }
        };
        img.onerror = () => reject(new Error('Failed to load image for compression'));
        img.src = uri;
      });
    } else {
      // Camera photos can be huge; resize/compress before base64 upload to avoid server limits.
      let uploadUri = uri;
      try {
        console.log('[CivicSankalp] Compressing image:', uri.slice(0, 80));
        const manipulated = await ImageManipulator.manipulateAsync(
          uri,
          [{ resize: { width: 800 } }],
          { compress: 0.2, format: ImageManipulator.SaveFormat.JPEG },
        );
        if (manipulated?.uri) {
          uploadUri = manipulated.uri;
          console.log('[CivicSankalp] Compressed URI:', uploadUri.slice(0, 80));
        }
      } catch (compressErr) {
        console.warn('[CivicSankalp] Image compression failed, using original:', compressErr);
      }
      const base64 = await FileSystem.readAsStringAsync(uploadUri, {
        encoding: 'base64',
      });
      const sizeKB = Math.round((base64.length * 3) / 4 / 1024);
      console.log(`[CivicSankalp] Base64 payload size: ${sizeKB}KB (${base64.length} chars)`);
      // After manipulation we always save as JPEG
      return { base64, mimeType: 'image/jpeg' };
    }
  }

  async function validateAndAddImages(uris: string[]) {
    setValidatingImage(true);
    setIsAnalyzingImage(true);
    const validUris: string[] = [];
    let rejectedCount = 0;
    let rejectedReason = '';

    for (const uri of uris) {
      try {
        const { base64, mimeType } = await uriToBase64(uri);
        const apiUrl = new URL('/api/validate-image', getApiUrl());
        console.log(`[CivicSankalp] Calling validate-image at ${apiUrl.toString()}, payload ${Math.round(base64.length / 1024)}KB`);
        const res = await fetch(apiUrl.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64: base64, mimeType }),
        });
        console.log(`[CivicSankalp] validate-image response: ${res.status}`);
        // Fail-open: validation should never block reporting if the AI service is down / rate-limited.
        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          console.warn(`[CivicSankalp] validate-image failed (${res.status}):`, errText.slice(0, 300));
          validUris.push(uri);
          continue;
        }
        const result = await res.json();
        console.log('[CivicSankalp] validate-image result:', JSON.stringify(result).slice(0, 500));
        if (result?.error) {
          console.warn('[CivicSankalp] validate-image returned error:', result.error);
          validUris.push(uri);
          continue;
        }
        if (result.valid) {
          validUris.push(uri);

          // Zero-touch: auto-fill from AI triage, but never overwrite non-empty user input.
          // (Users often tap into fields before taking the photo, which would otherwise block autofill.)
          if (!title.trim() && typeof result.title === 'string' && result.title.trim()) setTitle(result.title.trim());
          if (!description.trim() && typeof result.description === 'string' && result.description.trim()) {
            setDescription(result.description.trim());
          }
          if (!category && typeof result.category === 'string' && result.category.trim()) {
            setCategory(result.category.trim() as IssueCategory);
          }
        } else {
          rejectedCount++;
          rejectedReason = result.reason || 'Image does not show a civic issue.';
        }
      } catch (validateErr) {
        console.warn('[CivicSankalp] validateAndAddImages error:', validateErr);
        validUris.push(uri);
      }
    }

    setValidatingImage(false);
    setIsAnalyzingImage(false);

    if (validUris.length > 0) {
      setImageUris(prev => [...prev, ...validUris].slice(0, 5));
    }
    if (rejectedCount > 0) {
      Alert.alert(
        'Invalid Image',
        `${rejectedReason}\n\nPlease upload a real civic issue.`,
      );
    }
  }

  async function startRecording() {
    try {
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Microphone permission', 'Please allow microphone access to record your issue description.');
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
      });

      const rec = new Audio.Recording();
      // Strict WAV pipeline for Azure Speech SDK.
      const recordingOptions: Audio.RecordingOptions = {
        android: {
          extension: '.wav',
          outputFormat: Audio.AndroidOutputFormat.DEFAULT,
          audioEncoder: Audio.AndroidAudioEncoder.DEFAULT,
          sampleRate: 16000,
          numberOfChannels: 1,
          bitRate: 256000,
        },
        ios: {
          extension: '.wav',
          audioQuality: Audio.IOSAudioQuality.HIGH,
          outputFormat: Audio.IOSOutputFormat.LINEARPCM,
          sampleRate: 16000,
          numberOfChannels: 1,
          bitRate: 256000,
          linearPCMBitDepth: 16,
          linearPCMIsBigEndian: false,
          linearPCMIsFloat: false,
        },
        web: undefined as any,
      };
      await rec.prepareToRecordAsync(recordingOptions);
      await rec.startAsync();
      setRecording(rec);
      if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (e: any) {
      Alert.alert('Could not start recording', e?.message ?? 'Please try again.');
    }
  }

  async function stopRecordingAndTranscribe() {
    if (!recording) return;
    setTranscribing(true);
    try {
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();
      setRecording(null);
      if (!uri) throw new Error('Recording failed (no file URI).');

      const apiUrl = new URL('/api/voice/transcribe', getApiUrl());
      const fd = new FormData();
      fd.append('audio', {
        uri,
        name: 'voice.wav',
        type: 'audio/wav',
      } as any);

      const res = await fetch(apiUrl.toString(), {
        method: 'POST',
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const hint = typeof data?.error === 'string' ? data.error : '';
        throw new Error(hint || `Transcription failed (${res.status}).`);
      }

      const text = typeof data?.text === 'string' ? data.text.trim() : '';
      if (!text) throw new Error('No transcription text received.');

      setDescription((prev) => (prev?.trim() ? `${prev.trim()}\n${text}` : text));
      setDescTouched(true);
    } catch (e: any) {
      Alert.alert('Voice transcription failed', e?.message ?? 'Please try again.');
      try {
        setRecording(null);
      } catch { }
    } finally {
      setTranscribing(false);
    }
  }

  async function uploadImageToServer(uri: string): Promise<string | null> {
    try {
      const { base64, mimeType } = await uriToBase64(uri);
      const apiUrl = new URL('/api/upload-image', getApiUrl());
      const res = await fetch(apiUrl.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64, mimeType }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        // Surface useful server messages (e.g. payload too large) to the user.
        throw new Error(text || `Upload failed (${res.status})`);
      }
      const data = await res.json();
      return data.url || null;
    } catch (e) {
      console.warn('uploadImageToServer failed:', e);
      return null;
    }
  }

  const captureLocation = useCallback(async () => {
    setLoadingLocation(true);
    setLocationError('');
    setLocationNotice('');
    try {
      if (Platform.OS === 'web') {
        setLocation(DEFAULT_LOCATION());
        setAddress(DEFAULT_ADDRESS());
        setWardNumber('');
        if (typeof navigator !== 'undefined' && navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(
            (position) => {
              setLocation({ latitude: position.coords.latitude, longitude: position.coords.longitude });
              setAddress(`${position.coords.latitude.toFixed(4)}, ${position.coords.longitude.toFixed(4)}`);
            },
            () => { },
            { timeout: 5000 }
          );
        }
      } else {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          setLocation(DEFAULT_LOCATION());
          setAddress(DEFAULT_ADDRESS());
          setLocationNotice('Location permission denied. Using default location. You can retry after enabling permission.');
          setLoadingLocation(false);
          return;
        }

        // Prefer higher accuracy for precise issue location.
        // On emulators this still depends on the emulator "Location" panel.
        // On real devices this may take a few seconds to converge.
        let loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Highest,
        });

        // If accuracy is poor, fall back to last known position (often better indoors).
        const acc = typeof loc.coords.accuracy === 'number' ? loc.coords.accuracy : Infinity;
        if (!Number.isFinite(acc) || acc > 80) {
          const last = await Location.getLastKnownPositionAsync({});
          if (last?.coords?.latitude && last?.coords?.longitude) {
            loc = last as any;
            setLocationNotice('Using last known location (GPS signal is weak).');
          } else {
            setLocationNotice('GPS accuracy is low. Move closer to a window / open area for better precision.');
          }
        }
        const lat = loc.coords.latitude;
        const lon = loc.coords.longitude;

        // Harden for Android emulator: if location is clearly outside India, use local default.
        if (!isLikelyInIndia(lat, lon)) {
          setLocation(DEFAULT_LOCATION());
          setAddress(DEFAULT_ADDRESS());
          setWardNumber('');
          setLocationNotice(
            'Device location appears outside India (common on emulators). Using default Kolhapur location. Set emulator GPS via ⋮ → Location, then retry.',
          );
          setLoadingLocation(false);
          return;
        }

        setLocation({ latitude: lat, longitude: lon });

        try {
          const [geo] = await Location.reverseGeocodeAsync({
            latitude: lat,
            longitude: lon,
          });
          if (geo) {
            const parts = [geo.street, geo.district, geo.city, geo.region].filter(Boolean);
            setAddress(parts.join(', '));
            const wardGuess =
              (geo as any).subregion ||
              (geo as any).district ||
              (geo as any).cityDistrict ||
              '';
            setWardNumber(wardGuess ? String(wardGuess).slice(0, 50) : '');
          }
        } catch {
          setAddress(`${loc.coords.latitude.toFixed(4)}, ${loc.coords.longitude.toFixed(4)}`);
          setWardNumber('');
        }
      }
    } catch {
      setLocation(DEFAULT_LOCATION());
      setAddress(DEFAULT_ADDRESS());
      setLocationNotice('Could not fetch precise location. Using default location for now.');
    } finally {
      setLoadingLocation(false);
    }
  }, [DEFAULT_ADDRESS, DEFAULT_LOCATION]);

  useEffect(() => {
    captureLocation();
  }, [captureLocation]);

  useEffect(() => {
    // Request mic permission early so the first tap is smooth.
    Audio.requestPermissionsAsync().catch(() => { });
  }, []);

  async function takePhoto() {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow access to your camera.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      quality: 0.2,
      allowsEditing: true,
      aspect: [4, 3],
      exif: false,
    });

    if (!result.canceled) {
      await validateAndAddImages([result.assets[0].uri]);
    }
  }

  const removeImage = (index: number) => {
    setImageUris(prev => prev.filter((_, i) => i !== index));
  };

  const TITLE_MIN = 5;
  const DESC_MIN = 15;

  const submitMutation = useMutation({
    mutationFn: async (vars?: { ignoreDuplicate?: boolean }) => {
      if (!title.trim() || title.trim().length < TITLE_MIN) throw new Error(`Title must be at least ${TITLE_MIN} characters`);
      if (!description.trim() || description.trim().length < DESC_MIN) throw new Error(`Description must be at least ${DESC_MIN} characters`);
      if (!category) throw new Error('Please select a category');
      if (!location) throw new Error('Location is required');
      if (!userId) throw new Error('Please complete your profile first');

      // Upload images to server before creating report
      let serverImageUrls: string[] = [];
      if (imageUris.length > 0) {
        const uploadResults = await Promise.all(imageUris.map(uploadImageToServer));
        const failedCount = uploadResults.filter((u) => u === null).length;
        if (failedCount > 0) {
          throw new Error(
            failedCount === imageUris.length
              ? 'Photo upload failed. Please check your connection and try again.'
              : `${failedCount} of ${imageUris.length} photos failed to upload. Please try again.`
          );
        }
        serverImageUrls = uploadResults as string[];
      }

      return createReport({
        title: title.trim(),
        description: description.trim(),
        category,
        latitude: location.latitude,
        longitude: location.longitude,
        address: address || 'Unknown location',
        wardNumber: wardNumber || undefined,
        imageUris: serverImageUrls,
        reporterId: userId,
        isAnonymous,
        isEmergency,
        ignoreDuplicate: vars?.ignoreDuplicate,
      });
    },
    onSuccess: async (data) => {
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      await refreshUser();
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['myReports'] });
      queryClient.invalidateQueries({ queryKey: ['leaderboard'] });
      setTitle('');
      setDescription('');
      setCategory(null);
      setImageUris([]);
      setIsAnonymous(false);
      Alert.alert(
        'Report Submitted',
        'Your civic issue report has been submitted. AI is analyzing it for priority scoring. You earned 5 impact points!',
        [
          { text: 'View Reports', onPress: () => router.push('/(tabs)/my-reports') },
          { text: 'OK' },
        ]
      );
    },
    onError: (err: Error) => {
      if (err.message.startsWith('409:')) {
        let duplicateId: string | null = null;
        let dupMessage = 'A similar report may already exist nearby. Submit anyway?';
        try {
          const afterCode = err.message.slice(err.message.indexOf(':') + 1).trim();
          const jsonStart = afterCode.indexOf('{');
          const jsonStr = jsonStart >= 0 ? afterCode.slice(jsonStart) : afterCode;
          const parsed = JSON.parse(jsonStr);
          if (parsed?.duplicateId && parsed?.message) {
            duplicateId = parsed.duplicateId;
            dupMessage = parsed.message;
          }
        } catch {
          // JSON parse failed — use generic message
        }

        if (Platform.OS !== 'web') {
          const buttons: any[] = [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Submit Anyway', onPress: () => submitMutation.mutate({ ignoreDuplicate: true }) },
          ];
          if (duplicateId) {
            buttons.unshift({ text: 'View Existing', onPress: () => router.push({ pathname: '/report/[id]', params: { id: duplicateId! } }) });
          }
          Alert.alert('Similar Issue Found', dupMessage, buttons);
        } else {
          // Web: window.confirm() is reliably supported
          const proceed = window.confirm(`Similar Issue Found\n\n${dupMessage}\n\nClick OK to submit anyway, or Cancel to go back.`);
          if (proceed) {
            submitMutation.mutate({ ignoreDuplicate: true });
          }
        }
        return;
      }
      Alert.alert('Error', err.message);
    },
  });

  const isFormComplete = title.trim().length >= TITLE_MIN && description.trim().length >= DESC_MIN && category && location;

  function validateAndSubmit() {
    const missing: string[] = [];
    if (!category) missing.push('Select a category');
    if (!title.trim() || title.trim().length < TITLE_MIN) missing.push(`Title needs at least ${TITLE_MIN} characters`);
    if (!description.trim() || description.trim().length < DESC_MIN) missing.push(`Description needs at least ${DESC_MIN} characters`);
    if (!location) missing.push('Location is required');
    if (!userId) missing.push('Please complete your profile first');
    if (missing.length > 0) {
      Alert.alert('Almost there', missing.join('\n'));
      return;
    }
    // Submit directly — form validation above is sufficient guard
    submitMutation.mutate({});
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={90}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: Platform.OS === 'web' ? 34 + 84 + 20 : 120 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.headerSection, { paddingTop: (insets.top || webTopInset) + 8 }]}>
          <Text style={styles.headerTitle}>Report Issue</Text>
          <Text style={styles.headerSubtitle}>Help improve your community</Text>
        </View>

        <View style={styles.aiNotice}>
          <MaterialCommunityIcons name="robot-outline" size={16} color={colors.accent} />
          <Text style={styles.aiNoticeText}>AI will analyze your report for smart priority scoring</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Category</Text>
          <CategoryPicker selected={category} onSelect={setCategory} />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Title</Text>
          <TextInput
            style={styles.input}
            placeholder="Brief title of the issue"
            placeholderTextColor={colors.textTertiary}
            value={title}
            onChangeText={setTitle}
            onBlur={() => setTitleTouched(true)}
            maxLength={100}
          />
          <View style={styles.fieldFooter}>
            {titleTouched && title.trim().length > 0 && title.trim().length < TITLE_MIN ? (
              <Text style={styles.fieldHint}>{TITLE_MIN - title.trim().length} more characters needed</Text>
            ) : <Text style={styles.charCount} />}
            <Text style={styles.charCount}>{title.length}/100</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Description</Text>
          <View style={styles.descriptionActions}>
            <Pressable
              style={({ pressed }) => [
                styles.voiceButton,
                (recording || transcribing) && styles.voiceButtonActive,
                pressed && { opacity: 0.8 },
              ]}
              onPress={() => {
                if (transcribing) return;
                if (recording) stopRecordingAndTranscribe();
                else startRecording();
              }}
              accessibilityRole="button"
              accessibilityLabel={recording ? 'Stop recording' : 'Tap to record voice'}
            >
              {transcribing ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <MaterialCommunityIcons
                  name={recording ? 'stop-circle-outline' : 'microphone-outline'}
                  size={18}
                  color="#fff"
                />
              )}
              <Text style={styles.voiceButtonText}>
                {transcribing ? 'Transcribing…' : recording ? 'Stop' : '🎤 Tap to Record Voice'}
              </Text>
            </Pressable>
          </View>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="Describe the issue in detail"
            placeholderTextColor={colors.textTertiary}
            value={description}
            onChangeText={setDescription}
            onBlur={() => setDescTouched(true)}
            multiline
            numberOfLines={4}
            maxLength={1000}
            textAlignVertical="top"
          />
          <View style={styles.fieldFooter}>
            {descTouched && description.trim().length > 0 && description.trim().length < DESC_MIN ? (
              <Text style={styles.fieldHint}>{DESC_MIN - description.trim().length} more characters needed</Text>
            ) : <Text style={styles.charCount} />}
            <Text style={styles.charCount}>{description.length}/1000</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Photos</Text>
          <View style={styles.imageSection}>
            {imageUris.map((uri, i) => (
              <View key={i} style={styles.imageWrapper}>
                <Image source={{ uri }} style={styles.imageThumb} contentFit="cover" />
                <Pressable style={styles.removeImage} onPress={() => removeImage(i)}>
                  <Ionicons name="close-circle" size={22} color={colors.error} />
                </Pressable>
              </View>
            ))}
            {validatingImage ? (
              <View style={styles.imageValidating}>
                <ActivityIndicator color={colors.primary} size="small" />
                <Text style={styles.imageValidatingText}>
                  {isAnalyzingImage ? 'Azure AI analyzing issue...' : 'Checking image...'}
                </Text>
              </View>
            ) : imageUris.length < 5 ? (
              <View style={styles.imageActions}>
                <Pressable style={styles.imageButton} onPress={takePhoto}>
                  <MaterialCommunityIcons name="camera" size={24} color={colors.primary} />
                  <Text style={styles.imageButtonText}>Camera</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Location</Text>
          <View style={styles.locationCard}>
            {loadingLocation ? (
              <View style={styles.locationLoading}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.locationLoadingText}>Getting your location...</Text>
              </View>
            ) : locationError ? (
              <Pressable style={styles.locationError} onPress={captureLocation}>
                <MaterialCommunityIcons name="map-marker-alert" size={24} color={colors.error} />
                <Text style={styles.locationErrorText}>{locationError}</Text>
                <Text style={styles.retryText}>Tap to retry</Text>
              </Pressable>
            ) : location ? (
              <View style={styles.locationInfo}>
                <MaterialCommunityIcons name="map-marker-check" size={24} color={colors.accent} />
                <View style={styles.locationDetails}>
                  <Text style={styles.locationAddress} numberOfLines={2}>{address}</Text>
                  {wardNumber ? <Text style={styles.locationWard}>Detected ward/locality: {wardNumber}</Text> : null}
                  <Text style={styles.locationCoords}>
                    {location.latitude.toFixed(6)}, {location.longitude.toFixed(6)}
                  </Text>
                </View>
                <Pressable onPress={captureLocation}>
                  <MaterialCommunityIcons name="refresh" size={20} color={colors.primaryLight} />
                </Pressable>
              </View>
            ) : null}
            {locationNotice ? <Text style={styles.locationNotice}>{locationNotice}</Text> : null}
          </View>
        </View>

        <Pressable
          style={[styles.anonymousToggle, isAnonymous && styles.anonymousToggleActive]}
          onPress={() => setIsAnonymous(prev => !prev)}
          accessibilityRole="checkbox"
          accessibilityLabel="Post anonymously"
          accessibilityHint="Hides your name from public report views"
          accessibilityState={{ checked: isAnonymous }}
        >
          <MaterialCommunityIcons
            name={isAnonymous ? 'account-off' : 'account-off-outline'}
            size={20}
            color={isAnonymous ? '#fff' : colors.textSecondary}
          />
          <View style={styles.anonymousTextGroup}>
            <Text style={[styles.anonymousLabel, isAnonymous && styles.anonymousLabelActive]}>
              {isAnonymous ? 'Posting anonymously' : 'Post anonymously'}
            </Text>
            <Text style={[styles.anonymousNote, isAnonymous && styles.anonymousNoteActive]}>
              Your name will be hidden from the public, but admins can still verify ownership.
            </Text>
          </View>
          <View style={[styles.anonymousCheck, isAnonymous && styles.anonymousCheckActive]}>
            {isAnonymous && <MaterialCommunityIcons name="check" size={12} color="#fff" />}
          </View>
        </Pressable>

        <Pressable
          style={[styles.emergencyToggle, isEmergency && styles.emergencyToggleActive]}
          onPress={() => setIsEmergency(prev => !prev)}
          accessibilityRole="checkbox"
          accessibilityLabel="Mark as urgent"
          accessibilityHint="Use for safety hazards that need immediate attention"
          accessibilityState={{ checked: isEmergency }}
        >
          <MaterialCommunityIcons
            name={isEmergency ? 'alert-circle' : 'alert-circle-outline'}
            size={20}
            color={isEmergency ? '#fff' : colors.error}
          />
          <View style={styles.emergencyTextGroup}>
            <Text style={[styles.emergencyLabel, isEmergency && styles.emergencyLabelActive]}>
              {isEmergency ? 'Marked as Urgent' : 'Mark as Urgent'}
            </Text>
            <Text style={[styles.emergencyNote, isEmergency && styles.emergencyNoteActive]}>
              For immediate safety hazards needing priority attention
            </Text>
          </View>
          <View style={[styles.emergencyCheck, isEmergency && styles.emergencyCheckActive]}>
            {isEmergency && <MaterialCommunityIcons name="check" size={12} color="#fff" />}
          </View>
        </Pressable>

        <Pressable
          testID="submit-report-button"
          accessibilityRole="button"
          accessibilityLabel="Submit civic issue report"
          accessibilityHint="Sends your issue details to municipal review"
          style={({ pressed }) => [
            styles.submitButton,
            !isFormComplete && styles.submitDisabled,
            pressed && styles.submitPressed,
          ]}
          onPress={validateAndSubmit}
          disabled={submitMutation.isPending}
        >
          {submitMutation.isPending ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <MaterialCommunityIcons name="send" size={20} color="#fff" />
              <Text style={styles.submitText}>Submit Report</Text>
            </>
          )}
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
  },
  headerSection: {
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  headerTitle: {
    fontSize: 28,
    fontFamily: 'Inter_700Bold',
    color: colors.text,
  },
  headerSubtitle: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: colors.textSecondary,
    marginTop: 4,
  },
  aiNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.accent + '12',
    borderRadius: 10,
    padding: 10,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: colors.accent + '30',
  },
  aiNoticeText: {
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    color: colors.accent,
    flex: 1,
  },
  section: {
    marginBottom: 20,
  },
  sectionLabel: {
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
    color: colors.text,
    marginBottom: 10,
  },
  input: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    fontFamily: 'Inter_400Regular',
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
  },
  textArea: {
    minHeight: 100,
    paddingTop: 14,
  },
  descriptionActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: 8,
  },
  voiceButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.primary,
  },
  voiceButtonActive: {
    backgroundColor: colors.error,
  },
  voiceButtonText: {
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
    color: '#fff',
  },
  charCount: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: colors.textTertiary,
    textAlign: 'right',
    marginTop: 4,
  },
  fieldFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  fieldHint: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: colors.error,
  },
  imageSection: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  imageWrapper: {
    position: 'relative',
  },
  imageThumb: {
    width: 80,
    height: 80,
    borderRadius: 12,
    backgroundColor: colors.surfaceSecondary,
  },
  removeImage: {
    position: 'absolute',
    top: -6,
    right: -6,
  },
  imageActions: {
    flexDirection: 'row',
    gap: 10,
  },
  imageButton: {
    width: 80,
    height: 80,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    gap: 4,
  },
  imageButtonText: {
    fontSize: 10,
    fontFamily: 'Inter_400Regular',
    color: colors.primaryLight,
  },
  imageValidating: {
    width: 80,
    height: 80,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    gap: 6,
  },
  imageValidatingText: {
    fontSize: 9,
    fontFamily: 'Inter_400Regular',
    color: colors.textTertiary,
    textAlign: 'center',
  },
  locationCard: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  locationLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  locationLoadingText: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: colors.textSecondary,
  },
  locationError: {
    alignItems: 'center',
    gap: 6,
  },
  locationErrorText: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: colors.error,
  },
  retryText: {
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
    color: colors.primaryLight,
  },
  locationInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  locationDetails: {
    flex: 1,
  },
  locationAddress: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: colors.text,
    lineHeight: 20,
  },
  locationWard: {
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
    color: colors.primaryLight,
    marginTop: 2,
  },
  locationCoords: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: colors.textTertiary,
    marginTop: 2,
  },
  locationNotice: {
    marginTop: 10,
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: colors.error,
    lineHeight: 17,
  },
  submitButton: {
    backgroundColor: colors.accent,
    borderRadius: 14,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
    ...shadows.accent(colors.accent),
  } as object,
  submitDisabled: {
    backgroundColor: colors.textTertiary,
  },
  submitPressed: {
    transform: [{ scale: 0.98 }],
  },
  submitText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
  },
  emergencyToggle: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderRadius: 12, padding: 14, marginBottom: 16,
    backgroundColor: colors.error + '08',
    borderWidth: 1.5, borderColor: colors.error + '35',
  },
  emergencyToggleActive: {
    backgroundColor: colors.error,
    borderColor: colors.error,
  },
  emergencyTextGroup: { flex: 1 },
  emergencyLabel: {
    fontSize: 14, fontFamily: 'Inter_600SemiBold', color: colors.error,
  },
  emergencyLabelActive: { color: '#fff' },
  emergencyNote: {
    fontSize: 11, fontFamily: 'Inter_400Regular', color: colors.error + 'AA', marginTop: 2,
  },
  emergencyNoteActive: { color: 'rgba(255,255,255,0.75)' },
  emergencyCheck: {
    width: 20, height: 20, borderRadius: 10,
    borderWidth: 1.5, borderColor: colors.error + '60',
    alignItems: 'center', justifyContent: 'center',
  },
  emergencyCheckActive: {
    backgroundColor: 'rgba(255,255,255,0.25)',
    borderColor: 'rgba(255,255,255,0.5)',
  },
  anonymousToggle: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderRadius: 12, padding: 14, marginBottom: 10,
    backgroundColor: colors.surface,
    borderWidth: 1.5, borderColor: colors.border,
  },
  anonymousToggleActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  anonymousTextGroup: { flex: 1 },
  anonymousLabel: {
    fontSize: 14, fontFamily: 'Inter_600SemiBold', color: colors.text,
  },
  anonymousLabelActive: { color: '#fff' },
  anonymousNote: {
    fontSize: 11, fontFamily: 'Inter_400Regular', color: colors.textSecondary, marginTop: 2,
  },
  anonymousNoteActive: { color: 'rgba(255,255,255,0.75)' },
  anonymousCheck: {
    width: 20, height: 20, borderRadius: 10,
    borderWidth: 1.5, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  anonymousCheckActive: {
    backgroundColor: 'rgba(255,255,255,0.25)',
    borderColor: 'rgba(255,255,255,0.5)',
  },
});
