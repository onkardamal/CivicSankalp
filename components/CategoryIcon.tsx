import React from 'react';
import { View, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import colors from '@/constants/colors';
import { IssueCategory, getCategoryInfo } from '@/constants/categories';

export default function CategoryIcon({ category, size = 32, showBg = true }: {
  category: IssueCategory;
  size?: number;
  showBg?: boolean;
}) {
  const info = getCategoryInfo(category);
  const catColor = colors.category[category];

  if (!showBg) {
    return <MaterialCommunityIcons name={info.icon as any} size={size} color={catColor} />;
  }

  return (
    <View style={[styles.container, { backgroundColor: catColor + '18', width: size + 16, height: size + 16, borderRadius: (size + 16) / 2 }]}>
      <MaterialCommunityIcons name={info.icon as any} size={size} color={catColor} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
