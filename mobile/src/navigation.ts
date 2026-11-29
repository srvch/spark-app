import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Category } from './config';
import type { Place } from './types';

export type RootStackParamList = {
  Tabs: undefined;
  Spark: { id: string; title?: string; justCreated?: boolean };
  Chat: { id: string; title?: string };
  ChatInfo: { id: string };
  Inbox: undefined;
  Interests: undefined;
  MySparks: undefined;
  EditSpark: { id: string };
  AdminReports: undefined;
  HostProfile: { id: string; name?: string };
  Create: { startsAt?: string; place?: Place; category?: Category } | undefined;
  AreaPicker: { target: 'browse' | 'create'; current?: string };
  StartTime: { value: string };
  AllSparks: { lat: number; lng: number };
};

export type RootProps<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;

export type { Category };
