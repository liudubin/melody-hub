import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { t } from '../../src/i18n';
import { Body, Button, Card, Label, SectionTitle, useStyles } from '../../src/ui/components';

export default function HomeScreen() {
  const router = useRouter();
  const styles = useStyles();

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingTop: 24 }}>
      <View>
        <SectionTitle style={styles.title}>MelodyHub</SectionTitle>
        <Label>{t('tabs.search')} · iOS 多音源聚合音乐播放器</Label>
      </View>

      <Card>
        <SectionTitle>{t('home.phase0Title')}</SectionTitle>
        <Body>{t('home.phase0Desc')}</Body>
        <Label>• 远程 mp3 流可播放、暂停、拖动</Label>
        <Label>• 锁屏后音乐不中断，控制中心可控制</Label>
        <Label>• 锁屏「下一首 / 上一首」触发 JS 队列切歌</Label>
        <Button title={t('home.openSpike')} onPress={() => router.push('/spike')} style={{ alignSelf: 'flex-start' }} />
      </Card>
    </ScrollView>
  );
}
