import React, { useCallback, useState, useMemo, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, RefreshControl, Platform, TextInput, ActivityIndicator } from 'react-native';
import MapView, { Marker } from '@/components/MapView';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useQuery, useQueryClient, useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import colors, { shadows } from '@/constants/colors';
import { useAuth } from '@/lib/auth-context';
import { getAllReports, getPublicStats } from '@/lib/data-store';
import { Report } from '@/lib/types';
import { CATEGORIES, IssueCategory, IssueStatus, STATUS_LABELS, getCategoryInfo } from '@/constants/categories';
import ReportCard from '@/components/ReportCard';

function StatsCard({ icon, label, value, color }: { icon: string; label: string; value: number; color: string }) {
  return (
    <View style={statsStyles.card}>
      <View style={[statsStyles.iconBg, { backgroundColor: color + '15' }]}>
        <MaterialCommunityIcons name={icon as any} size={20} color={color} />
      </View>
      <Text style={statsStyles.value}>{value}</Text>
      <Text style={statsStyles.label}>{label}</Text>
    </View>
  );
}

const statsStyles = StyleSheet.create({
  card: {
    flex: 1, backgroundColor: colors.surface, borderRadius: 14, padding: 14,
    alignItems: 'center',
    ...shadows.sm,
  } as object,
  iconBg: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  value: { fontSize: 22, fontFamily: 'Inter_700Bold', color: colors.text },
  label: { fontSize: 11, fontFamily: 'Inter_400Regular', color: colors.textSecondary, marginTop: 2 },
});

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { user, userId, refreshUser } = useAuth();
  const webTopInset = Platform.OS === 'web' ? 67 : 0;
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [activeCategory, setActiveCategory] = useState<IssueCategory | 'all'>('all');
  const [activeStatus, setActiveStatus] = useState<IssueStatus | 'all'>('all');
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const {
    data,
    isLoading,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage
  } = useInfiniteQuery({
    queryKey: ['reports', userId ?? 'guest'],
    queryFn: ({ pageParam }) => getAllReports({ pageParam, viewerId: userId }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => lastPage.length === 20 ? allPages.length * 20 : undefined,
    staleTime: 0,
  });

  const { data: cityStats } = useQuery({
    queryKey: ['publicStats'],
    queryFn: getPublicStats,
    staleTime: 60_000,
  });

  const reports: Report[] = useMemo(() => {
    return data?.pages.flat() || [];
  }, [data]);

  const handleSearchChange = useCallback((text: string) => {
    setSearch(text);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      setDebouncedSearch(text);
    }, 300);
  }, []);

  useEffect(() => {
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, []);

  const filteredReports = useMemo(() => {
    let result = reports;
    if (activeCategory !== 'all') {
      result = result.filter(r => r.category === activeCategory);
    }
    if (activeStatus !== 'all') {
      result = result.filter(r => r.status === activeStatus);
    }
    const q = debouncedSearch.trim().toLowerCase();
    if (q) {
      const words = q.split(/\s+/).filter(Boolean);
      result = result.filter(r => {
        const haystack = [
          r.title,
          r.description,
          r.address,
          r.reporterName,
          getCategoryInfo(r.category).label,
          r.wardNumber || '',
        ].join(' ').toLowerCase();
        return words.every(word => haystack.includes(word));
      });
      // Sort: title matches first
      result = [...result].sort((a, b) => {
        const aTitle = a.title.toLowerCase().includes(q) ? 1 : 0;
        const bTitle = b.title.toLowerCase().includes(q) ? 1 : 0;
        return bTitle - aTitle;
      });
    }
    return result;
  }, [reports, debouncedSearch, activeCategory, activeStatus]);

  const onRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await refreshUser();
      await queryClient.invalidateQueries({ queryKey: ['publicStats'] });
      await refetch();
    } finally {
      setIsRefreshing(false);
    }
  }, [refreshUser, refetch, queryClient]);

  const clearFilters = useCallback(() => {
    setActiveCategory('all');
    setActiveStatus('all');
    handleSearchChange('');
    setDebouncedSearch('');
  }, [handleSearchChange]);

  const renderHeader = useCallback(() => (
    <View>
      <LinearGradient
        colors={[colors.primary, colors.primaryLight]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[headerStyles.gradient, { paddingTop: (insets.top || webTopInset) + 16 }]}
      >
        <View style={headerStyles.topRow}>
          <View style={headerStyles.greeting}>
            <Text style={headerStyles.hello}>Namaste,</Text>
            <Text style={headerStyles.name}>{user?.fullName || 'Citizen'}</Text>
          </View>
          <View style={headerStyles.pointsBadge}>
            <MaterialCommunityIcons name="star-four-points" size={16} color="#FFD700" />
            <Text style={headerStyles.pointsText}>{user?.impactPoints || 0}</Text>
          </View>
        </View>

        <Text style={headerStyles.tagline}>Making our city better, one report at a time</Text>
      </LinearGradient>

      <View style={headerStyles.statsRow}>
        <StatsCard icon="file-document-outline" label="Reports" value={user?.totalReports || 0} color={colors.primary} />
        <StatsCard icon="check-decagram" label="Resolved" value={user?.resolvedReports || 0} color={colors.accent} />
        <StatsCard icon="star-four-points" label="Points" value={user?.impactPoints || 0} color="#FFD700" />
      </View>

      {cityStats ? (
        <View style={headerStyles.transparencyCard}>
          <Text style={headerStyles.transparencyTitle}>City-wide transparency</Text>
          <View style={headerStyles.transparencyRow}>
            <View style={headerStyles.transparencyItem}>
              <Text style={headerStyles.transparencyValue}>{cityStats.total}</Text>
              <Text style={headerStyles.transparencyLabel}>Total reports</Text>
            </View>
            <View style={headerStyles.transparencyDivider} />
            <View style={headerStyles.transparencyItem}>
              <Text style={headerStyles.transparencyValue}>{cityStats.responseRate}%</Text>
              <Text style={headerStyles.transparencyLabel}>Reviewed</Text>
            </View>
            <View style={headerStyles.transparencyDivider} />
            <View style={headerStyles.transparencyItem}>
              <Text style={headerStyles.transparencyValue}>
                {cityStats.avgResolutionDays != null ? `${cityStats.avgResolutionDays}d` : '—'}
              </Text>
              <Text style={headerStyles.transparencyLabel}>Avg resolution</Text>
            </View>
          </View>
          <Text style={headerStyles.transparencyFootnote}>
            Aggregated from all civic reports. Category-specific times are shown on each report.
          </Text>
        </View>
      ) : null}

      <View style={headerStyles.searchSection}>
        <View style={[headerStyles.searchBar, search.length > 0 && headerStyles.searchBarActive]}>
          <Ionicons name="search" size={18} color={search.length > 0 ? colors.primary : colors.textTertiary} />
          <TextInput
            style={headerStyles.searchInput}
            placeholder="Search by title, location, category..."
            placeholderTextColor={colors.textTertiary}
            value={search}
            onChangeText={handleSearchChange}
            returnKeyType="search"
            clearButtonMode="never"
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel="Search civic reports"
            accessibilityHint="Type keywords to filter issues by title, location, or category"
          />
          {search.length > 0 && (
            <Pressable
              onPress={() => { handleSearchChange(''); setDebouncedSearch(''); }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
            </Pressable>
          )}
        </View>
        {search.length > 0 && (
          <Text style={headerStyles.searchHint}>
            {search !== debouncedSearch
              ? 'Searching...'
              : filteredReports.length === 0
                ? 'No results — try different keywords'
                : `${filteredReports.length} result${filteredReports.length !== 1 ? 's' : ''} for "${debouncedSearch.trim()}"`}
          </Text>
        )}

        <FlatList
          horizontal
          data={[{ key: 'all', label: 'All', icon: 'view-grid' }, ...CATEGORIES.map(c => ({ key: c.key, label: c.label, icon: c.icon }))]}
          keyExtractor={item => item.key}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={headerStyles.categoryList}
          renderItem={({ item }) => {
            const isActive = activeCategory === item.key;
            return (
              <Pressable
                onPress={() => setActiveCategory(item.key as IssueCategory | 'all')}
                style={[headerStyles.categoryChip, isActive && headerStyles.categoryChipActive]}
                accessibilityRole="button"
                accessibilityLabel={`Filter category ${item.label}`}
                accessibilityState={{ selected: isActive }}
              >
                <MaterialCommunityIcons
                  name={item.icon as any}
                  size={14}
                  color={isActive ? '#fff' : colors.textSecondary}
                />
                <Text style={[headerStyles.categoryText, isActive && headerStyles.categoryTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          }}
        />

        <FlatList
          horizontal
          data={[
            { key: 'all', label: 'All Statuses' },
            { key: 'pending', label: STATUS_LABELS.pending },
            { key: 'verified', label: STATUS_LABELS.verified },
            { key: 'in_progress', label: STATUS_LABELS.in_progress },
            { key: 'resolved', label: STATUS_LABELS.resolved },
            { key: 'rejected', label: STATUS_LABELS.rejected },
          ]}
          keyExtractor={item => item.key}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={headerStyles.statusList}
          renderItem={({ item }) => {
            const isActive = activeStatus === item.key;
            return (
              <Pressable
                onPress={() => setActiveStatus(item.key as IssueStatus | 'all')}
                style={[headerStyles.statusChip, isActive && headerStyles.statusChipActive]}
                accessibilityRole="button"
                accessibilityLabel={`Filter status ${item.label}`}
                accessibilityState={{ selected: isActive }}
              >
                <Text style={[headerStyles.statusText, isActive && headerStyles.statusTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          }}
        />
      </View>

      <View style={headerStyles.sectionHeader}>
        <View>
          <Text style={headerStyles.sectionTitle}>
            {activeCategory === 'all' && !debouncedSearch ? 'Recent Reports' : 'Results'}
          </Text>
          <Text style={headerStyles.sectionCount}>{filteredReports.length} found</Text>
        </View>
        <View style={headerStyles.viewToggleContainer}>
          <Pressable
            style={[headerStyles.viewToggleBtn, viewMode === 'list' && headerStyles.viewToggleBtnActive]}
            onPress={() => setViewMode('list')}
            accessibilityRole="button"
            accessibilityLabel="List view"
            accessibilityState={{ selected: viewMode === 'list' }}
          >
            <Ionicons name="list" size={18} color={viewMode === 'list' ? '#fff' : colors.textSecondary} />
          </Pressable>
          <Pressable
            style={[headerStyles.viewToggleBtn, viewMode === 'map' && headerStyles.viewToggleBtnActive]}
            onPress={() => setViewMode('map')}
            accessibilityRole="button"
            accessibilityLabel="Map view"
            accessibilityState={{ selected: viewMode === 'map' }}
          >
            <Ionicons name="map" size={18} color={viewMode === 'map' ? '#fff' : colors.textSecondary} />
          </Pressable>
        </View>
      </View>
    </View>
  ), [
    insets.top,
    webTopInset,
    user?.fullName,
    user?.totalReports,
    user?.resolvedReports,
    user?.impactPoints,
    cityStats,
    search,
    debouncedSearch,
    filteredReports.length,
    activeCategory,
    activeStatus,
    viewMode,
    handleSearchChange,
  ]);

  const renderEmpty = () => {
    if (isLoading) {
      return (
        <View style={emptyStyles.container}>
          {[1, 2, 3].map(i => (
            <View key={i} style={emptyStyles.skeleton}>
              <View style={emptyStyles.skeletonHeader}>
                <View style={[emptyStyles.skeletonCircle, { opacity: 0.3 }]} />
                <View style={emptyStyles.skeletonLines}>
                  <View style={[emptyStyles.skeletonLine, { width: '60%', opacity: 0.3 }]} />
                  <View style={[emptyStyles.skeletonLine, { width: '40%', opacity: 0.2 }]} />
                </View>
              </View>
              <View style={[emptyStyles.skeletonLine, { width: '90%', opacity: 0.25 }]} />
              <View style={[emptyStyles.skeletonLine, { width: '70%', opacity: 0.2 }]} />
            </View>
          ))}
        </View>
      );
    }

    if (debouncedSearch || activeCategory !== 'all' || activeStatus !== 'all') {
      return (
        <View style={emptyStyles.empty}>
          <View style={emptyStyles.emptyIconWrap}>
            <MaterialCommunityIcons name="filter-variant-remove" size={40} color={colors.primaryLight} />
          </View>
          <Text style={emptyStyles.emptyTitle}>Nothing matches</Text>
          <Text style={emptyStyles.emptyText}>
            {debouncedSearch
              ? `No reports match "${debouncedSearch.trim()}". Try shorter or broader words.`
              : activeStatus !== 'all'
                ? `No ${STATUS_LABELS[activeStatus].toLowerCase()} issues with the current filters.`
                : 'No reports in this category yet'}
          </Text>
          <Pressable
            style={({ pressed }) => [emptyStyles.clearBtn, pressed && { opacity: 0.85 }]}
            onPress={clearFilters}
            accessibilityRole="button"
            accessibilityLabel="Clear all filters"
          >
            <Text style={emptyStyles.clearBtnText}>Clear filters</Text>
          </Pressable>
        </View>
      );
    }

    return (
      <View style={emptyStyles.empty}>
        <View style={emptyStyles.emptyIconWrap}>
          <MaterialCommunityIcons name="map-marker-radius" size={40} color={colors.accent} />
        </View>
        <Text style={emptyStyles.emptyTitle}>Your community feed starts here</Text>
        <Text style={emptyStyles.emptyText}>
          Report potholes, waste, water issues, and more — neighbours can support and track progress.
        </Text>
        <Pressable
          style={({ pressed }) => [emptyStyles.primaryCta, pressed && { opacity: 0.9 }]}
          onPress={() => {
            if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.push('/(tabs)/report');
          }}
          accessibilityRole="button"
          accessibilityLabel="Report a civic issue"
        >
          <MaterialCommunityIcons name="plus-circle-outline" size={20} color="#fff" />
          <Text style={emptyStyles.primaryCtaText}>Report an issue</Text>
        </Pressable>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {viewMode === 'map' ? (
        <View style={styles.mapContainer}>
          <View style={styles.mapWrapper}>
            <MapView
              style={StyleSheet.absoluteFillObject}
              initialRegion={{
                latitude: reports[0]?.latitude || 16.7321807,
                longitude: reports[0]?.longitude || 74.2405188,
                latitudeDelta: 0.1,
                longitudeDelta: 0.1,
              }}
              bounds={
                filteredReports.length > 1
                  ? ([
                      Math.min(...filteredReports.map(r => r.longitude)),
                      Math.min(...filteredReports.map(r => r.latitude)),
                      Math.max(...filteredReports.map(r => r.longitude)),
                      Math.max(...filteredReports.map(r => r.latitude)),
                    ] as [number, number, number, number])
                  : undefined
              }
              showsUserLocation
            >
              {filteredReports.map(report => (
                <Marker
                  key={report.id}
                  coordinate={{ latitude: report.latitude, longitude: report.longitude }}
                  title={report.title}
                  description={getCategoryInfo(report.category).label}
                  pinColor={report.status === 'resolved' ? 'green' : report.status === 'in_progress' ? 'orange' : 'red'}
                  onPress={() => router.push({ pathname: '/report/[id]', params: { id: report.id } })}
                  onCalloutPress={() => router.push({ pathname: '/report/[id]', params: { id: report.id } })}
                />
              ))}
            </MapView>

            {/* Floating controls */}
            <View style={[mapOverlayStyles.topBar, { paddingTop: (insets.top || webTopInset) + 10 }]}>
              <View style={mapOverlayStyles.leftInfo}>
                <Text style={mapOverlayStyles.title}>Map view</Text>
                <Text style={mapOverlayStyles.subtitle}>{filteredReports.length} found</Text>
              </View>
              <View style={mapOverlayStyles.toggleWrap}>
                <Pressable
                  style={[mapOverlayStyles.toggleBtn, mapOverlayStyles.toggleBtnActive]}
                  onPress={() => setViewMode('map')}
                  accessibilityRole="button"
                  accessibilityLabel="Map view"
                  accessibilityState={{ selected: true }}
                >
                  <Ionicons name="map" size={18} color="#fff" />
                </Pressable>
                <Pressable
                  style={mapOverlayStyles.toggleBtn}
                  onPress={() => setViewMode('list')}
                  accessibilityRole="button"
                  accessibilityLabel="List view"
                  accessibilityState={{ selected: false }}
                >
                  <Ionicons name="list" size={18} color={colors.textSecondary} />
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      ) : (
        <FlatList
          data={filteredReports}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <ReportCard report={item} onPress={() => router.push({ pathname: '/report/[id]', params: { id: item.id } })} />
          )}
          ListHeaderComponent={renderHeader}
          ListEmptyComponent={renderEmpty}
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.primary} />
          }
          contentContainerStyle={[styles.list, { paddingBottom: Platform.OS === 'web' ? 34 + 84 : 100 }]}
          showsVerticalScrollIndicator={false}
          scrollEnabled={!!reports.length || isLoading}
          keyboardShouldPersistTaps="handled"
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) {
              fetchNextPage();
            }
          }}
          onEndReachedThreshold={0.5}
          ListFooterComponent={isFetchingNextPage ? <ActivityIndicator style={{ margin: 20 }} color={colors.primary} /> : null}
        />
      )}

      <Pressable
        style={({ pressed }) => [fabStyles.fab, pressed && fabStyles.fabPressed]}
        onPress={() => {
          if (Platform.OS !== 'web') {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          }
          router.push('/(tabs)/report');
        }}
        accessibilityRole="button"
        accessibilityLabel="Create new report"
        accessibilityHint="Opens the civic issue report form"
      >
        <LinearGradient
          colors={[colors.accent, colors.accentDark]}
          style={fabStyles.fabGradient}
        >
          <Ionicons name="add" size={28} color="#fff" />
        </LinearGradient>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  list: { flexGrow: 1 },
  mapContainer: { flex: 1 },
  mapWrapper: { flex: 1, overflow: 'hidden' },
});

const mapOverlayStyles = StyleSheet.create({
  topBar: {
    position: 'absolute',
    left: 12,
    right: 12,
    top: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    pointerEvents: 'box-none',
  },
  leftInfo: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: 1,
    borderColor: colors.borderLight,
    maxWidth: '60%',
  },
  title: { fontSize: 14, fontFamily: 'Inter_600SemiBold', color: colors.text },
  subtitle: { fontSize: 12, fontFamily: 'Inter_400Regular', color: colors.textSecondary, marginTop: 2 },
  toggleWrap: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 12,
    padding: 2,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  toggleBtn: {
    width: 44,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleBtnActive: { backgroundColor: colors.primary },
});

const headerStyles = StyleSheet.create({
  gradient: {
    paddingHorizontal: 20,
    paddingBottom: 32,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  greeting: { flex: 1 },
  hello: { fontSize: 14, color: 'rgba(255,255,255,0.7)', fontFamily: 'Inter_400Regular' },
  name: { fontSize: 24, color: '#fff', fontFamily: 'Inter_700Bold', marginTop: 2 },
  pointsBadge: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, gap: 6,
  },
  pointsText: { color: '#fff', fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  tagline: { color: 'rgba(255,255,255,0.6)', fontSize: 13, fontFamily: 'Inter_400Regular', marginTop: 4 },
  statsRow: { flexDirection: 'row', gap: 10, marginHorizontal: 16, marginTop: -20, marginBottom: 16 },
  transparencyCard: {
    marginHorizontal: 16,
    marginBottom: 16,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  } as object,
  transparencyTitle: {
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  transparencyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  transparencyItem: { flex: 1, alignItems: 'center' },
  transparencyDivider: { width: 1, height: 36, backgroundColor: colors.borderLight },
  transparencyValue: {
    fontSize: 20,
    fontFamily: 'Inter_700Bold',
    color: colors.text,
  },
  transparencyLabel: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: colors.textTertiary,
    marginTop: 4,
    textAlign: 'center',
  },
  transparencyFootnote: {
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
    color: colors.textTertiary,
    marginTop: 12,
    lineHeight: 16,
  },
  searchSection: { paddingHorizontal: 16, marginBottom: 16, gap: 10 },
  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: colors.surface, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 10,
    borderWidth: 1, borderColor: colors.border,
  },
  searchBarActive: {
    borderColor: colors.primary + '60',
    backgroundColor: colors.primary + '05',
  },
  searchInput: {
    flex: 1, fontSize: 15, fontFamily: 'Inter_400Regular',
    color: colors.text, paddingVertical: 0,
  },
  searchHint: {
    fontSize: 12, fontFamily: 'Inter_400Regular',
    color: colors.textSecondary, paddingHorizontal: 4,
  },
  categoryList: { gap: 8, paddingRight: 4 },
  categoryChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 7,
    borderRadius: 20, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border,
  },
  categoryChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  categoryText: { fontSize: 13, fontFamily: 'Inter_400Regular', color: colors.textSecondary },
  categoryTextActive: { color: '#fff', fontFamily: 'Inter_600SemiBold' },
  statusList: { gap: 8, paddingRight: 4 },
  statusChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statusChipActive: { backgroundColor: colors.accent + '15', borderColor: colors.accent + '70' },
  statusText: { fontSize: 12, fontFamily: 'Inter_400Regular', color: colors.textSecondary },
  statusTextActive: { color: colors.accent, fontFamily: 'Inter_600SemiBold' },
  sectionHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, marginBottom: 12,
  },
  sectionTitle: { fontSize: 18, fontFamily: 'Inter_600SemiBold', color: colors.text, letterSpacing: -0.3 },
  sectionCount: { fontSize: 12, fontFamily: 'Inter_400Regular', color: colors.textTertiary, marginTop: 2 },
  viewToggleContainer: {
    flexDirection: 'row', backgroundColor: colors.surface,
    borderRadius: 8, padding: 2, borderWidth: 1, borderColor: colors.border,
  },
  viewToggleBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  viewToggleBtnActive: { backgroundColor: colors.primary },
});

const emptyStyles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  skeleton: { backgroundColor: colors.surface, borderRadius: 16, padding: 16, marginHorizontal: 16, gap: 10 },
  skeletonHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  skeletonCircle: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surfaceSecondary },
  skeletonLines: { flex: 1, gap: 6 },
  skeletonLine: { height: 12, borderRadius: 6, backgroundColor: colors.surfaceSecondary },
  empty: { alignItems: 'center', padding: 48, gap: 12, paddingHorizontal: 24 },
  emptyIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
    ...shadows.sm,
  } as object,
  emptyTitle: { fontSize: 18, fontFamily: 'Inter_600SemiBold', color: colors.text, textAlign: 'center' },
  emptyText: {
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 21,
    maxWidth: 320,
  },
  clearBtn: {
    marginTop: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  clearBtnText: { fontSize: 14, fontFamily: 'Inter_600SemiBold', color: colors.primary },
  primaryCta: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: colors.primary,
    ...shadows.md,
  } as object,
  primaryCtaText: { fontSize: 15, fontFamily: 'Inter_600SemiBold', color: '#fff' },
});

const fabStyles = StyleSheet.create({
  fab: {
    position: 'absolute', right: 20,
    bottom: Platform.OS === 'web' ? 34 + 84 + 8 : 100,
    ...shadows.accent(colors.accent),
  },
  fabPressed: { transform: [{ scale: 0.92 }] },
  fabGradient: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.35)',
  },
});
