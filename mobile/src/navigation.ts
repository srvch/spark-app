import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Category } from './config';
import type { Place, SparkSummary } from './types';

export type RootStackParamList = {
  Tabs: undefined;
  Spark: { id: string; title?: string; justCreated?: boolean; cancelPrompt?: number };
  Chat: { id: string; title?: string };
  ChatInfo: { id: string };
  Inbox: undefined;
  Interests: undefined;
  EditPrompts: undefined;
  Interested: { id: string };
  SwipeSparks: undefined;
  MySparks: undefined;
  EditSpark: { id: string };
  AdminReports: undefined;
  AdminCrashes: undefined;
  Saved: undefined;
  Passport: undefined;
  People: { id: string };
  HostTools: { id: string; title?: string };
  FreeTime: undefined;
  Plans: undefined;
  Mystery: undefined;
  NotificationSettings: undefined;
  HostProfile: { id: string; name?: string };
  Create: { startsAt?: string; place?: Place; category?: Category } | undefined;
  AreaPicker: { target: 'browse' | 'create' | 'trip'; current?: string };
  TravelPlan: { place?: Place } | undefined;
  StartTime: { value: string };
  AllSparks: { lat: number; lng: number };
  /** Full-screen map of the Sparks from Browse, centred on the search point. */
  BrowseMap: { lat: number; lng: number; radiusKm: number; sparks: SparkSummary[]; mineIds?: string[] };
};

export type RootProps<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;

export type { Category };

/** The part of navigation the swipe view needs: going back to the list. */
export type NavigationLike = { goBack: () => void };
