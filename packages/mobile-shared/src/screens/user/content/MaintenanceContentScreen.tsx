import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon, IoniconName } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';

type ModuleRow = {
  key: string;
  label: string;
  enabled: boolean;
  icon: IoniconName;
};

const normalizeBool = (value: unknown) => value === true || value === 1 || value === '1';

export function MaintenanceContentScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const generalQuery = useQuery({
    queryKey: ['general-setting'],
    queryFn: () => userService.getGeneralSettings(),
  });

  const moduleQuery = useQuery({
    queryKey: ['module-setting'],
    queryFn: () => userService.getModuleSettings(),
  });

  const general = generalQuery.data ?? {};
  const moduleSetting =
    moduleQuery.data?.module_setting && typeof moduleQuery.data.module_setting === 'object'
      ? moduleQuery.data.module_setting
      : {};

  const modules = useMemo<ModuleRow[]>(
    () => [
      { key: 'wallet_enabled', label: 'Wallet', enabled: normalizeBool(moduleSetting.wallet_enabled), icon: 'wallet-outline' },
      { key: 'transfer_enabled', label: 'Transfers', enabled: normalizeBool(moduleSetting.transfer_enabled), icon: 'swap-horizontal-outline' },
      { key: 'payment_enabled', label: 'Payments', enabled: normalizeBool(moduleSetting.payment_enabled), icon: 'card-outline' },
      { key: 'bill_pay_enabled', label: 'Bill Pay', enabled: normalizeBool(moduleSetting.bill_pay_enabled), icon: 'receipt-outline' },
      { key: 'request_money_enabled', label: 'Request Money', enabled: normalizeBool(moduleSetting.request_money_enabled), icon: 'hand-right-outline' },
      { key: 'bank_transfer_enabled', label: 'Bank Transfer', enabled: normalizeBool(moduleSetting.bank_transfer_enabled), icon: 'business-outline' },
      { key: 'benefits_enabled', label: 'Benefits', enabled: normalizeBool(moduleSetting.benefits_enabled), icon: 'gift-outline' },
      { key: 'airtime_enabled', label: 'Airtime', enabled: normalizeBool(moduleSetting.airtime_enabled), icon: 'phone-portrait-outline' },
    ],
    [moduleSetting],
  );

  const enabledCount = modules.filter((item) => item.enabled).length;
  const maintenanceMode = normalizeBool(moduleSetting.maintenance_mode);
  const loading = generalQuery.isLoading || moduleQuery.isLoading;
  const errorText = extractApiErrorMessage(
    generalQuery.error ?? moduleQuery.error,
    'Latest app status could not be loaded.',
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="System Status"
        subtitle="Live backend module and support information"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <Button
            label="Refresh"
            size="sm"
            variant="secondary"
            fullWidth={false}
            onPress={() => {
              void generalQuery.refetch();
              void moduleQuery.refetch();
            }}
            disabled={loading}
          />
        }
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={maintenanceMode ? gradients.brandSoft : gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View style={styles.heroTextWrap}>
              <Text style={styles.heroLabel}>{String(general.app_name ?? 'NyZen')}</Text>
              <Text style={styles.heroTitle}>{maintenanceMode ? 'Maintenance mode is active' : 'Core services are online'}</Text>
              <Text style={styles.heroSubtitle}>
                {maintenanceMode
                  ? 'Some user actions may be restricted until maintenance is completed.'
                  : `${enabledCount} of ${modules.length} user-facing services are available right now.`}
              </Text>
            </View>
            <View style={styles.heroIconWrap}>
              <AppIcon ionicon={maintenanceMode ? 'build-outline' : 'shield-checkmark-outline'} size={18} color={colors.white} />
            </View>
          </View>

          <View style={styles.heroStatsRow}>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatLabel}>Status</Text>
              <Text style={styles.heroStatValue}>{maintenanceMode ? 'Maintenance' : 'Online'}</Text>
            </View>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatLabel}>Modules</Text>
              <Text style={styles.heroStatValue}>{enabledCount}/{modules.length}</Text>
            </View>
          </View>
        </LinearGradient>

        {loading ? (
          <Card>
            <View style={styles.centerRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Loading latest module state...</Text>
            </View>
          </Card>
        ) : null}

        {!loading && (generalQuery.error || moduleQuery.error) ? (
          <Card>
            <Text style={styles.errorText}>{errorText}</Text>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>User Modules</Text>
          {modules.map((item) => (
            <View key={item.key} style={styles.moduleRow}>
              <View style={styles.moduleLeft}>
                <View style={[styles.moduleIcon, item.enabled ? styles.moduleIconActive : styles.moduleIconInactive]}>
                  <AppIcon ionicon={item.icon} size={16} color={item.enabled ? colors.success : colors.body} />
                </View>
                <View style={styles.moduleTextWrap}>
                  <Text style={styles.moduleLabel}>{item.label}</Text>
                  <Text style={styles.moduleValue}>{item.enabled ? 'Available' : 'Paused'}</Text>
                </View>
              </View>
              <AppIcon
                ionicon={item.enabled ? 'checkmark-circle' : 'close-circle'}
                size={18}
                color={item.enabled ? colors.success : colors.danger}
              />
            </View>
          ))}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Support & Environment</Text>
          <View style={styles.metaRow}><Text style={styles.metaLabel}>Support Email</Text><Text style={styles.metaValue}>{String(general.support_email ?? 'Not configured')}</Text></View>
          <View style={styles.metaRow}><Text style={styles.metaLabel}>Default Currency</Text><Text style={styles.metaValue}>{String(general.currency ?? 'USD')}</Text></View>
          <View style={styles.metaRow}><Text style={styles.metaLabel}>Timezone</Text><Text style={styles.metaValue}>{String(general.timezone ?? 'UTC')}</Text></View>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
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
    heroStatsRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    heroStatCard: {
      flex: 1,
      borderRadius: radius.l,
      padding: spacing.s,
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.16)',
    },
    heroStatLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.8)',
    },
    heroStatValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.white,
    },
    centerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    helperText: {
      fontFamily: fonts.regular,
      fontSize: 12,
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
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    moduleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    moduleLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      flex: 1,
      minWidth: 0,
    },
    moduleIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
    },
    moduleIconActive: {
      backgroundColor: isDark ? 'rgba(21, 128, 61, 0.16)' : '#EAF8F1',
      borderColor: isDark ? 'rgba(21, 128, 61, 0.28)' : '#CDEEDC',
    },
    moduleIconInactive: {
      backgroundColor: colors.surfaceAlt,
      borderColor: colors.borderLight,
    },
    moduleTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    moduleLabel: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    moduleValue: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    metaLabel: {
      flex: 1,
      minWidth: 0,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    metaValue: {
      flex: 1,
      minWidth: 0,
      textAlign: 'right',
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
  });
