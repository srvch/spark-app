import { useEffect } from 'react';
import { useSession } from '../session';
import { registerForPush, unregisterPush } from '../pushRegistration';

/** Registers the phone for push while someone is signed in, and removes it when they sign out. Renders nothing. */
export function PushSetup() {
  const { me } = useSession();
  const id = me?.userId;
  useEffect(() => {
    if (!id) return;
    void registerForPush();
    return () => {
      void unregisterPush();
    };
  }, [id]);
  return null;
}
