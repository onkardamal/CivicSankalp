import React from 'react';
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import colors from '@/constants/colors';
import { CATEGORIES, IssueCategory } from '@/constants/categories';

export default function CategoryPicker({ selected, onSelect }: {
  selected: IssueCategory | null;
  onSelect: (category: IssueCategory) => void;
}) {
  return (
    <View style={styles.grid}>
      {CATEGORIES.map((cat) => {
        const isSelected = selected === cat.key;
        const catColor = colors.category[cat.key];

        return (
          <Pressable
            key={cat.key}
            onPress={() => {
              if (Platform.OS !== 'web') {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              }
              onSelect(cat.key);
            }}
            style={({ pressed }) => [
              styles.item,
              isSelected && { backgroundColor: catColor + '15', borderColor: catColor },
              pressed && { opacity: 0.8 },
            ]}
          >
            <View style={[styles.iconContainer, { backgroundColor: catColor + '15' }]}>
              <MaterialCommunityIcons name={cat.icon as any} size={24} color={catColor} />
            </View>
            <Text style={[styles.label, isSelected && { color: catColor, fontFamily: 'Inter_600SemiBold' }]}>
              {cat.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  item: {
    width: '30%',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  label: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
