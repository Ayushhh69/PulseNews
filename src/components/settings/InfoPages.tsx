/**
 * The two pages of plain words under Settings: what the app keeps and
 * sends (Privacy), and where the news comes from (About the sources).
 * Both describe what the code does; when the code changes, so must they.
 */
import React from 'react';
import { View, Linking, StyleSheet } from 'react-native';
import AppText from '../AppText';
import Button from '../Button';
import Rule from '../Rule';
import { space } from '../../constants/colors';

const Block: React.FC<{ title: string; children: string[] }> = ({
  title,
  children,
}) => (
  <View style={styles.block}>
    <AppText variant="title" headingLevel={2} style={styles.blockTitle}>
      {title}
    </AppText>
    {children.map((paragraph, index) => (
      <AppText
        key={index}
        variant="body"
        color="textSecondary"
        style={styles.paragraph}
      >
        {paragraph}
      </AppText>
    ))}
  </View>
);

const open = (url: string) => () => {
  Linking.openURL(url).catch(() => undefined);
};

export const PrivacyPage: React.FC = () => (
  <View>
    <Block title="No account, no tracking">
      {[
        'PulseNews has no sign-in, no analytics, no advertising and no tracking cookies. Nothing follows what you read.',
      ]}
    </Block>
    <Rule />
    <Block title="Kept on this device">
      {[
        'Saved articles, your lists and notes, the topics you follow, muted sources and keywords, saved and recent searches, your reading history (which articles you opened, and the last 20 in full), and your settings.',
        'To work offline and to ask the news services less often, the app also keeps the last feeds and searches it loaded, the offline text and picture of saved articles, and AI summaries it has already fetched.',
        'All of it stays in this app’s storage on this device or browser. Removing the app or clearing the browser’s site data removes it. Settings, Your data lets you save a backup, bring one in, and clear the history and the kept news.',
      ]}
    </Block>
    <Rule />
    <Block title="Sent from this device">
      {[
        'To load news, the app sends the section, search words, country and language to its own server, which passes them to NewsAPI and GNews with the server’s key. Those services see the server’s address, not yours. The server keeps answers for a short time so that the same question is not asked twice; it keeps your address in memory for about a minute to limit abuse of the summary and offline-text functions.',
        'Photographs load straight from the publishers’ servers, which therefore see your address, as any website you visit does. “Text only” in Settings, Reading stops that.',
        'If AI summaries are on, the headline and the text the app holds for an article are sent through the app’s server to Anthropic’s Claude to write the summary. Turn them off in Settings, Reading.',
        'If offline reading is on, saving an article sends its address to the app’s server, which fetches the publisher’s page once to extract the text for you.',
        'On the web, the text faces load from Google Fonts, which sees your address when they load.',
        'Notifications on the web are made by this app in this browser while it is open; no push service is used. An Android build set up with Firebase subscribes the device to one Firebase topic per followed topic, which shares those topic names and a device token with Google.',
      ]}
    </Block>
    <Rule />
    <Block title="Opening an article">
      {[
        '“Read at the publisher” opens the publisher’s own site in your browser. What that site collects is under its own privacy policy.',
      ]}
    </Block>
  </View>
);

export const SourcesPage: React.FC = () => (
  <View>
    <Block title="Where the news comes from">
      {[
        'Headlines, descriptions, short excerpts, pictures and links come from two news services: NewsAPI (newsapi.org) and GNews (gnews.io). Each article names its publisher and links to the publisher’s page; the foot of an article says which of the two services supplied it.',
        'Both services cut an article’s content to a short excerpt (about 200 and 250 characters). PulseNews shows that excerpt and sends you to the publisher for the rest. The articles belong to their publishers.',
      ]}
    </Block>
    <View style={styles.links}>
      <Button variant="ghost" label="NewsAPI" onPress={open('https://newsapi.org')} />
      <Button variant="ghost" label="GNews" onPress={open('https://gnews.io')} />
    </View>
    <Rule />
    <Block title="How fresh it is">
      {[
        'On the services’ free plans, NewsAPI delivers articles a day late and GNews twelve hours late, and both search about a month back. Every feed says when it was last updated.',
        'Stories reported by several publishers are shown once, with the number of sources; “sources” on a story lists each publisher’s article.',
      ]}
    </Block>
    <Rule />
    <Block title="What is and is not shown">
      {[
        'The order of a feed is the services’ own, newest first. Nothing is ranked by what you read, and nothing is labelled trending or popular, because the app has no such data.',
        'You can mute a publisher or a keyword, choose the country and language, and follow topics; those choices are the only things that change what you see.',
      ]}
    </Block>
    <Rule />
    <Block title="Offline text and summaries">
      {[
        'When offline reading is on, saving an article asks the app’s server to fetch the publisher’s page once and keep its text on this device for your own reading. It is never shown to anyone else. Turn it off in Settings, Reading.',
        'AI summaries are written by a language model from the headline and excerpt. They can be wrong; the publisher’s article is the source.',
      ]}
    </Block>
  </View>
);

const styles = StyleSheet.create({
  block: {
    paddingVertical: space.lg,
  },
  blockTitle: {
    marginBottom: space.xs,
  },
  paragraph: {
    marginBottom: space.sm,
  },
  links: {
    flexDirection: 'row',
    gap: space.xs,
    paddingBottom: space.lg,
  },
});
