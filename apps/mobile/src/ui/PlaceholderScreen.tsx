import { View } from 'react-native';
import { Body, Card, Label, SectionTitle } from './components';

export function PlaceholderScreen({ title, description }: { title: string; description: string }) {
  return (
    <View style={{ flex: 1, padding: 16 }}>
      <Card>
        <SectionTitle>{title}</SectionTitle>
        <Body>{description}</Body>
        <Label>MelodyHub · Phase 0 scaffold</Label>
      </Card>
    </View>
  );
}
