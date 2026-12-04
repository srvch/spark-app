import { PushSetup } from './src/components/PushSetup';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { installGlobalErrorReporting } from './src/errorReporting';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { DarkTheme, DefaultTheme, NavigationContainer, useNavigation, type LinkingOptions } from '@react-navigation/native';
import { colors as palette, isDarkMode, themedStyles, useThemeVersion } from './src/theme';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SessionProvider, useSession } from './src/session';
import type { RootStackParamList } from './src/navigation';
import { InterestsScreen } from './src/screens/InterestsScreen';
import { EditPromptsScreen } from './src/screens/EditPromptsScreen';
import { InterestedScreen } from './src/screens/InterestedScreen';
import { SwipeScreen } from './src/screens/SwipeScreen';
import { colors, radius } from './src/theme';
import { BrowseScreen } from './src/screens/BrowseScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { SignInScreen } from './src/screens/SignInScreen';
import { SparkScreen } from './src/screens/SparkScreen';
import { ChatScreen } from './src/screens/ChatScreen';
import { CreateScreen } from './src/screens/CreateScreen';
import { InboxScreen } from './src/screens/InboxScreen';
import { ChatsScreen } from './src/screens/ChatsScreen';
import { AllSparksScreen } from './src/screens/AllSparksScreen';
import { StartTimeScreen } from './src/screens/StartTimeScreen';
import { ChatInfoScreen } from './src/screens/ChatInfoScreen';
import { HostProfileScreen } from './src/screens/HostProfileScreen';
import { MySparksScreen } from './src/screens/MySparksScreen';
import { EditSparkScreen } from './src/screens/EditSparkScreen';
import { FirstRunTour } from './src/components/FirstRunTour';
import { setTarget } from './src/tour/targets';
import { AdminReportsScreen } from './src/screens/AdminReportsScreen';
import { AdminCrashesScreen } from './src/screens/AdminCrashesScreen';
import { SavedSparksScreen } from './src/screens/SavedSparksScreen';
import { PassportScreen } from './src/screens/PassportScreen';
import { PeopleScreen } from './src/screens/PeopleScreen';
import { HostToolsScreen } from './src/screens/HostToolsScreen';
import { FreeTimeScreen } from './src/screens/FreeTimeScreen';
import { MysterySparkScreen } from './src/screens/MysterySparkScreen';
import { PlansScreen } from './src/screens/PlansScreen';
import { NotificationSettingsScreen } from './src/screens/NotificationSettingsScreen';
import { AreaPickerScreen } from './src/screens/AreaPickerScreen';
import { BrowseMapScreen } from './src/screens/BrowseMapScreen';
import { TravelPlanScreen } from './src/screens/TravelPlanScreen';
import { ProfileSetupScreen } from './src/screens/ProfileSetupScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tabs = createBottomTabNavigator();

type IconName = keyof typeof Ionicons.glyphMap;

/** The floating dark tab bar from the approved design. Host opens Create; it is an action, not a screen. */
function FloatingTabBar({ state, navigation }: BottomTabBarProps) {
  const items: { route: string; label: string; icon: IconName; iconOn: IconName }[] = [
    { route: 'Explore', label: 'Explore', icon: 'compass-outline', iconOn: 'compass' },
    { route: 'Host', label: 'Host', icon: 'add', iconOn: 'add' },
    { route: 'Chats', label: 'Chats', icon: 'chatbubble-ellipses-outline', iconOn: 'chatbubble-ellipses' },
    { route: 'You', label: 'You', icon: 'person-circle-outline', iconOn: 'person-circle' },
  ];
  const current = state.routes[state.index]?.name;
  return (
    <View style={styles.tabWrap} pointerEvents="box-none">
      <View style={styles.tabBar}>
        {items.map((item) => {
          const active = current === item.route;
          return (
            <Pressable
              key={item.route}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.route === 'Host' ? 'Host a Spark' : item.label}
              ref={(v) => setTarget(item.route === 'Host' ? 'create' : item.route === 'Chats' ? 'chats' : `tab-${item.route}`, v)}
              onPress={() => {
                if (item.route === 'Host') navigation.navigate('Create' as never);
                else navigation.navigate(item.route as never);
              }}
              style={[styles.tabItem, active && styles.tabItemOn, item.route === 'Host' && styles.tabHost]}
            >
              <Ionicons
                name={item.route === 'Host' ? 'add' : active ? item.iconOn : item.icon}
                size={item.route === 'Host' ? 22 : 20}
                color={item.route === 'Host' ? colors.onPrimary : active ? colors.ink : colors.faint}
              />
              {active && item.route !== 'Host' && <Text style={styles.tabLabel}>{item.label}</Text>}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function MainTabs() {
  return (
    <Tabs.Navigator screenOptions={{ headerShown: false }} tabBar={(props) => <FloatingTabBar {...props} />}>
      <Tabs.Screen name="Explore" component={BrowseScreen} />
      <Tabs.Screen name="Host" component={BrowseScreen} />
      <Tabs.Screen name="Chats" component={ChatsScreen} />
      <Tabs.Screen name="You" component={ProfileScreen} />
    </Tabs.Navigator>
  );
}

function Root() {
  const { me, loading } = useSession();
  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  if (!me) return <SignInScreen />;
  // Before the app opens, new people add the details Spark needs: name, birthday (18+), terms and a photo.
  if (!me.profileComplete) return <ProfileSetupScreen />;

  return (
    <>
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="Tabs" component={MainTabs} options={{ headerShown: false }} />
      <Stack.Screen name="Spark" component={SparkScreen} options={{ headerShown: false }} />
      <Stack.Screen name="StartTime" component={StartTimeScreen} options={{ title: 'Start time' }} />
      <Stack.Screen name="AllSparks" component={AllSparksScreen} options={{ title: 'Starting soon' }} />
      <Stack.Screen name="BrowseMap" component={BrowseMapScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Chat" component={ChatScreen} options={{ title: 'Chat' }} />
      <Stack.Screen name="ChatInfo" component={ChatInfoScreen} options={{ title: 'Chat info' }} />
      <Stack.Screen name="Inbox" component={InboxScreen} options={{ headerShown: false }} />
      <Stack.Screen name="EditSpark" component={EditSparkScreen} options={{ headerShown: false }} />
      <Stack.Screen name="AdminReports" component={AdminReportsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="AdminCrashes" component={AdminCrashesScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Saved" component={SavedSparksScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Passport" component={PassportScreen} options={{ headerShown: false }} />
      <Stack.Screen name="People" component={PeopleScreen} options={{ headerShown: false }} />
      <Stack.Screen name="FreeTime" component={FreeTimeScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Plans" component={PlansScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Mystery" component={MysterySparkScreen} options={{ headerShown: false, animation: 'fade', gestureEnabled: false }} />
      <Stack.Screen name="HostTools" component={HostToolsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="NotificationSettings" component={NotificationSettingsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="MySparks" component={MySparksScreen} options={{ headerShown: false }} />
      <Stack.Screen name="HostProfile" component={HostProfileScreen} options={{ headerShown: false }} />
      <Stack.Screen name="AreaPicker" component={AreaPickerScreen} options={{ headerShown: false }} />
      <Stack.Screen name="TravelPlan" component={TravelPlanScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Interests" component={InterestsRoute} options={{ headerShown: false }} />
      <Stack.Screen name="EditPrompts" component={EditPromptsRoute} options={{ headerShown: false }} />
      <Stack.Screen name="Interested" component={InterestedScreen} options={{ headerShown: false }} />
      <Stack.Screen name="SwipeSparks" component={SwipeScreen} options={{ headerShown: false, animation: 'slide_from_bottom', gestureEnabled: false }} />
      <Stack.Screen
        name="Create"
        component={CreateScreen}
        options={{ title: 'New Spark', gestureEnabled: false }}
      />
    </Stack.Navigator>
    <FirstRunTour ready />
    </>
  );
}

/** The navigation colours for the theme in use right now. */
function navThemeFor() {
  const base = isDarkMode() ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: { ...base.colors, background: palette.bg, card: palette.surface, text: palette.ink, border: palette.border, primary: palette.primary },
  };
}

/** Deep links: spark://spark/<id> opens a Spark, spark://chat/<id> its chat, spark://host/<id> a host. */
const linking: LinkingOptions<RootStackParamList> = {
  prefixes: ['spark://'],
  config: { screens: { Spark: 'spark/:id', Chat: 'chat/:id', HostProfile: 'host/:id' } },
};

function EditPromptsRoute() {
  const nav = useNavigation();
  return <EditPromptsScreen navigation={{ goBack: () => nav.goBack() }} />;
}

function InterestsRoute() {
  const nav = useNavigation();
  return <InterestsScreen editing onDone={() => nav.goBack()} />;
}

installGlobalErrorReporting();

export default function App() {
  // Re-renders the whole app when the theme changes, so every screen redraws in the new colours.
  useThemeVersion();
  const navTheme = navThemeFor();
  return (
    <ErrorBoundary>
    <SafeAreaProvider>
      <SessionProvider>
        <PushSetup />
        <NavigationContainer linking={linking} theme={navTheme}>
          <Root />
        </NavigationContainer>
        <StatusBar style={isDarkMode() ? 'light' : 'dark'} />
      </SessionProvider>
    </SafeAreaProvider>
    </ErrorBoundary>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  headerBack: { marginLeft: 4 },
  badge: {
    position: 'absolute',
    top: 4,
    right: 6,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.onPrimary, fontSize: 10, fontWeight: '800' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  tabWrap: { position: 'absolute', left: 0, right: 0, bottom: 22, alignItems: 'center' },
  tabBar: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.dark, borderRadius: 32, padding: 6, shadowColor: colors.dark, shadowOpacity: 0.35, shadowRadius: 20, shadowOffset: { width: 0, height: 14 }, elevation: 10 },
  tabItem: { height: 52, minWidth: 52, borderRadius: 26, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  tabItemOn: { backgroundColor: colors.surface, paddingHorizontal: 18 },
  tabHost: { backgroundColor: colors.primary, width: 52, paddingHorizontal: 0 },
  tabLabel: { fontSize: 14, fontWeight: '700', color: colors.ink },
  close: { color: colors.primary, fontSize: 16, fontWeight: '600', borderRadius: radius.pill },
}));
