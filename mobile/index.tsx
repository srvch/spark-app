import { registerRootComponent } from 'expo';
import { useEffect, useState, type ComponentType } from 'react';
import { View } from 'react-native';
import { loadThemeChoice } from './src/appearance';

// The saved light/dark choice is read before the app module loads, because the colours are picked on import.
function Boot() {
  const [Root, setRoot] = useState<ComponentType | null>(null);
  useEffect(() => {
    void loadThemeChoice().then(() => {
      setRoot(() => require('./App').default as ComponentType);
    });
  }, []);
  return Root ? <Root /> : <View style={{ flex: 1, backgroundColor: '#F4F6F3' }} />;
}

// registerRootComponent calls AppRegistry.registerComponent('main', () => Boot);
registerRootComponent(Boot);
