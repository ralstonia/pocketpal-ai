import React, {useState, useCallback, useEffect} from 'react';
import {StatusBar, StyleSheet, View} from 'react-native';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {WelcomeScreen} from './screens/WelcomeScreen';
import {LiveSessionScreen} from './screens/LiveSessionScreen';
import {companionColors} from './theme/colors';
import {companionSettings} from './store/companionSettings';

export type CompanionRoute = 'WELCOME' | 'LIVE_SESSION';

export const CompanionApp: React.FC = () => {
  const [currentRoute, setCurrentRoute] = useState<CompanionRoute>('WELCOME');

  useEffect(() => {
    companionSettings.init();
  }, []);

  const handleStartSession = useCallback(() => {
    setCurrentRoute('LIVE_SESSION');
  }, []);

  const handleEndSession = useCallback(() => {
    setCurrentRoute('WELCOME');
  }, []);

  return (
    <SafeAreaProvider>
      <View style={styles.root}>
        <StatusBar
          barStyle={
            currentRoute === 'LIVE_SESSION' ? 'light-content' : 'dark-content'
          }
        />
        {currentRoute === 'WELCOME' ? (
          <WelcomeScreen onStartSession={handleStartSession} />
        ) : (
          <LiveSessionScreen onEndSession={handleEndSession} />
        )}
      </View>
    </SafeAreaProvider>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: companionColors.background,
  },
});
