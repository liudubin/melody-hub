import { type ComponentProps } from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { ColorValue } from 'react-native';
import { t } from '../../src/i18n';
import { useTheme } from '../../src/ui/tokens';

type IconName = ComponentProps<typeof Ionicons>['name'];
type TabBarIconProps = { focused: boolean; color: ColorValue | null; size: number };

export default function TabsLayout() {
  const theme = useTheme();
  const icon = (active: IconName, inactive: IconName) => {
    const TabBarIcon = ({ focused, color }: TabBarIconProps) => (
      <Ionicons
        name={focused ? active : inactive}
        size={22}
        color={typeof color === 'string' ? color : theme.colors.textSecondary}
      />
    );
    TabBarIcon.displayName = `TabIcon(${String(active)})`;
    return TabBarIcon;
  };

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: theme.colors.bg },
        headerTintColor: theme.colors.text,
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: theme.colors.bg },
        tabBarStyle: { backgroundColor: theme.colors.bg },
        tabBarActiveTintColor: theme.colors.accent,
        tabBarInactiveTintColor: theme.colors.textSecondary,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t('tabs.search'), tabBarIcon: icon('search', 'search-outline') }}
      />
      <Tabs.Screen
        name="library"
        options={{ title: t('tabs.library'), tabBarIcon: icon('library', 'library-outline') }}
      />
      <Tabs.Screen
        name="online"
        options={{ title: t('tabs.online'), tabBarIcon: icon('musical-notes', 'musical-notes-outline') }}
      />
      <Tabs.Screen
        name="playlists"
        options={{ title: t('tabs.playlists'), tabBarIcon: icon('list', 'list-outline') }}
      />
    </Tabs>
  );
}
