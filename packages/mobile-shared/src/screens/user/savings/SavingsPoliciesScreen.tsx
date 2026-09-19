import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import { Card, TopBar, fonts, gradients, radius, spacing } from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';
import { extractApiErrorMessage } from '../../../services/ui/helpers';

type Policy = {
  id: string | number;
  key?: string;
  title?: string;
  content?: string;
};

const isSavingsPolicy = (policy: Policy) => {
  const haystack = `${policy.key ?? ''} ${policy.title ?? ''} ${policy.content ?? ''}`.toLowerCase();
  return ['saving', 'savings', 'dps', 'deposit', 'partner'].some((needle) => haystack.includes(needle));
};

export function SavingsPoliciesScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [policies, setPolicies] = useState<Policy[]>([]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setIsLoading(true);
      setErrorText(null);
      try {
        const response = await userService.getPolicies();
        if (!mounted) return;
        const allPolicies = Array.isArray(response?.policies) ? response.policies : [];
        const relevantPolicies = allPolicies.filter(isSavingsPolicy);
        setPolicies(relevantPolicies.length ? relevantPolicies : allPolicies);
      } catch (error) {
        if (!mounted) return;
        setErrorText(extractApiErrorMessage(error, 'Savings partner policies could not be loaded.'));
        setPolicies([]);
      } finally {
        if (mounted) setIsLoading(false);
      }
    };

    void load();
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Partner Policies"
        subtitle="Savings terms and guidance"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View>
              <Text style={styles.heroLabel}>Savings Policies</Text>
              <Text style={styles.heroTitle}>Review partner rules before opening a DPS plan</Text>
            </View>
            <View style={styles.heroIcon}>
              <AppIcon ionicon="document-text-outline" size={18} color={colors.white} />
            </View>
          </View>
          <Text style={styles.heroBody}>
            Maturity, installment collection, missed payment handling, and partner terms are listed below.
          </Text>
        </LinearGradient>

        {errorText ? (
          <Card>
            <Text style={styles.errorText}>{errorText}</Text>
          </Card>
        ) : null}

        {policies.length ? (
          policies.map((policy) => (
            <Card key={String(policy.id)}>
              <Text style={styles.policyTitle}>{String(policy.title ?? 'Policy')}</Text>
              <Text style={styles.policyBody}>{String(policy.content ?? '')}</Text>
            </Card>
          ))
        ) : (
          <Card>
            <Text style={styles.emptyText}>
              {isLoading ? 'Loading savings partner policies...' : 'No savings partner policies are available right now.'}
            </Text>
          </Card>
        )}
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
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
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
      color: colors.white,
      lineHeight: 24,
      maxWidth: 260,
    },
    heroBody: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.88)',
      lineHeight: 18,
    },
    heroIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: 'rgba(255,255,255,0.18)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    errorText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.warning,
      lineHeight: 18,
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
      color: colors.body,
      lineHeight: 20,
    },
    emptyText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
    },
  });
