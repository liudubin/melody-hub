import { View } from 'react-native';
import { Body, Card, SectionTitle } from '../src/ui/components';
import { t } from '../src/i18n';

export default function PlayerScreen() {
  return (
    <View style={{ flex: 1, padding: 16 }}>
      <Card>
        <SectionTitle>MelodyHub Player</SectionTitle>
        <Body>{t('placeholder.player')}</Body>
      </Card>
    </View>
  );
}
