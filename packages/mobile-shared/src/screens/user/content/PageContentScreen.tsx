import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Card, Chip, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';

type Policy = {
  id: string | number;
  key?: string;
  title?: string;
  content?: string;
};

const getPolicyToken = (policy?: Policy | null) => String(policy?.key ?? policy?.id ?? '').trim();

export function PageContentScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, gradients } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const requestedKey = String(route.params?.policyKey ?? route.params?.pageKey ?? '').trim();
  const requestedTitle = String(route.params?.title ?? '').trim();
  const [selectedToken, setSelectedToken] = useState(requestedKey);

  const policiesQuery = useQuery({
    queryKey: ['policies'],
    queryFn: () => userService.getPolicies(),
  });

  const policies = useMemo<Policy[]>(() => {
    const rows = Array.isArray(policiesQuery.data?.policies) ? policiesQuery.data.policies : [];
    return rows.map((row: any) => ({
      id: row?.id ?? '',
      key: typeof row?.key === 'string' ? row.key : undefined,
      title: typeof row?.title === 'string' ? row.title : 'Policy',
      content: typeof row?.content === 'string' ? row.content : '',
    }));
  }, [policiesQuery.data?.policies]);

  useEffect(() => {
    if (!policies.length) return;

    const requestedMatch = requestedKey
      ? policies.find((item) => getPolicyToken(item) === requestedKey || String(item.id) === requestedKey)
      : null;

    if (requestedMatch) {
      setSelectedToken(getPolicyToken(requestedMatch) || String(requestedMatch.id));
      return;
    }

    const activeMatch = selectedToken
      ? policies.find((item) => getPolicyToken(item) === selectedToken || String(item.id) === selectedToken)
      : null;

    if (!activeMatch) {
      const first = policies[0];
      setSelectedToken(getPolicyToken(first) || String(first.id));
    }
  }, [policies, requestedKey, selectedToken]);

  const selectedPolicy = useMemo(() => {
    if (!policies.length) return null;
    return (
      policies.find((item) => getPolicyToken(item) === selectedToken || String(item.id) === selectedToken) ??
      policies.find((item) => getPolicyToken(item) === requestedKey || String(item.id) === requestedKey) ??
      policies[0]
    );
  }, [policies, requestedKey, selectedToken]);

  const paragraphs = useMemo(() => {
    const content = String(selectedPolicy?.content ?? '').trim();
    if (!content) return [];
    return content
      .split(/\n{2,}/)
      .map((item) => item.trim())
      .filter(Boolean);
  }, [selectedPolicy?.content]);

  const errorText = extractApiErrorMessage(policiesQuery.error, 'Latest policy content could not be loaded.');
  const title = requestedTitle || selectedPolicy?.title || 'Page Content';

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title={title}
        subtitle="Live policy content from backend"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View style={styles.heroTextWrap}>
              <Text style={styles.heroLabel}>Policy Library</Text>
              <Text style={styles.heroTitle}>{(selectedPolicy?.title ?? requestedTitle) || 'App policies'}</Text>
              <Text style={styles.heroSubtitle}>
                Review the latest legal, privacy, and service guidance before continuing.
              </Text>
            </View>
            <View style={styles.heroIconWrap}>
              <AppIcon ionicon="document-text-outline" size={18} color={colors.white} />
            </View>
          </View>
          <View style={styles.heroMetaRow}>
            <View style={styles.heroMetaPill}>
              <AppIcon ionicon="layers-outline" size={12} color={colors.white} />
              <Text style={styles.heroMetaText}>{policies.length} active pages</Text>
            </View>
          </View>
        </LinearGradient>

        {policiesQuery.isLoading ? (
          <Card>
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Loading latest policy pages...</Text>
            </View>
          </Card>
        ) : null}

        {!policiesQuery.isLoading && policiesQuery.error ? (
          <Card>
            <Text style={styles.errorText}>{errorText}</Text>
          </Card>
        ) : null}

        {!policiesQuery.isLoading && !policiesQuery.error && policies.length > 1 ? (
          <Card dense>
            <Text style={styles.sectionTitle}>Available Pages</Text>
            <View style={styles.chipWrap}>
              {policies.map((policy) => {
                const token = getPolicyToken(policy) || String(policy.id);
                return (
                  <Chip
                    key={token}
                    label={String(policy.title ?? 'Policy')}
                    selected={token === (getPolicyToken(selectedPolicy) || String(selectedPolicy?.id ?? ''))}
                    onPress={() => setSelectedToken(token)}
                  />
                );
              })}
            </View>
          </Card>
        ) : null}

        {!policiesQuery.isLoading && !policiesQuery.error && selectedPolicy ? (
          <Card>
            <Text style={styles.policyTitle}>{String(selectedPolicy.title ?? 'Policy')}</Text>
            {paragraphs.length ? (
              paragraphs.map((paragraph, index) => (
                <Text key={`${index}-${paragraph.slice(0, 16)}`} style={styles.policyBody}>
                  {paragraph}
                </Text>
              ))
            ) : (
              <Text style={styles.helperText}>No content has been published for this page yet.</Text>
            )}
          </Card>
        ) : null}

        {!policiesQuery.isLoading && !policiesQuery.error && !selectedPolicy ? (
          <Card>
            <Text style={styles.helperText}>No policy pages are available right now.</Text>
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    heroCard: {
      borderRadius: radius.xl,
      padding: spacing.m,
      marginBottom: spacing.m,
    },
    heroHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    heroTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    heroLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.84)',
    },
    heroTitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 18,
      lineHeight: 24,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: 'rgba(255,255,255,0.88)',
    },
    heroIconWrap: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: 'rgba(255,255,255,0.18)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroMetaRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    heroMetaPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.max,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs + 2,
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.16)',
    },
    heroMetaText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    loadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    helperText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    errorText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.danger,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    chipWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    policyTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    policyBody: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 20,
      color: colors.body,
      marginBottom: spacing.s,
    },
  });
