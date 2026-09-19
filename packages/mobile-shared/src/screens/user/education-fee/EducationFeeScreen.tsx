import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Chip, Input, ListItem, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type Institution = {
  id: string;
  code?: string;
  name: string;
  location?: string;
  color?: string;
  account_label?: string;
  account_placeholder?: string;
  field_hint?: string;
  min_amount?: number;
  max_amount?: number;
  fee_bdt?: number;
  settlement_eta?: string;
  supports_student_name?: boolean;
  supports_program?: boolean;
  supports_academic_session?: boolean;
  fee_types?: string[];
};

type RecentEducationPayment = {
  reference?: string;
  trx?: string;
  institution?: string;
  institution_id?: string;
  fee_type?: string;
  student_id?: string;
  student_name?: string;
  program?: string;
  academic_session?: string;
  payout_amount?: number;
  payout_currency?: string;
  created_at_diff?: string;
};

const fallbackQuickAmounts = [1000, 2500, 5000, 10000];

export function EducationFeeScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const activeCurrency = getActiveCurrency();
  const [selectedInstitutionId, setSelectedInstitutionId] = useState('');
  const [selectedFeeType, setSelectedFeeType] = useState('');
  const [studentId, setStudentId] = useState('');
  const [studentName, setStudentName] = useState('');
  const [program, setProgram] = useState('');
  const [academicSession, setAcademicSession] = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const [selectedQuickAmount, setSelectedQuickAmount] = useState<number | null>(2500);
  const [institutionModalVisible, setInstitutionModalVisible] = useState(false);
  const [institutionQuery, setInstitutionQuery] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const catalogQuery = useQuery({
    queryKey: ['education-fee-catalog'],
    queryFn: () => userService.getEducationFeeCatalog(),
    staleTime: 30_000,
  });

  const institutions = useMemo<Institution[]>(() => {
    const rows = Array.isArray(catalogQuery.data?.institutions) ? catalogQuery.data.institutions : [];
    return rows
      .map((row: any) => ({
        id: String(row?.id ?? '').trim(),
        code: String(row?.code ?? '').trim(),
        name: String(row?.name ?? '').trim(),
        location: String(row?.location ?? '').trim() || 'Bangladesh',
        color: String(row?.color ?? '').trim() || '#14B8A6',
        account_label: String(row?.account_label ?? '').trim() || 'Student ID',
        account_placeholder: String(row?.account_placeholder ?? '').trim() || 'Enter student ID',
        field_hint: String(row?.field_hint ?? '').trim(),
        min_amount: Number(row?.min_amount ?? 0),
        max_amount: Number(row?.max_amount ?? 0),
        fee_bdt: Number(row?.fee_bdt ?? 0),
        settlement_eta: String(row?.settlement_eta ?? '').trim(),
        supports_student_name: Boolean(row?.supports_student_name),
        supports_program: Boolean(row?.supports_program),
        supports_academic_session: Boolean(row?.supports_academic_session),
        fee_types: Array.isArray(row?.fee_types)
          ? row.fee_types.map((item: any) => String(item ?? '').trim()).filter(Boolean)
          : [],
      }))
      .filter((row) => row.id && row.name);
  }, [catalogQuery.data?.institutions]);

  useEffect(() => {
    if (!selectedInstitutionId && institutions.length > 0) {
      setSelectedInstitutionId(institutions[0].id);
    }
  }, [institutions, selectedInstitutionId]);

  const selectedInstitution = useMemo(
    () => institutions.find((item) => item.id === selectedInstitutionId) ?? null,
    [institutions, selectedInstitutionId],
  );

  const feeTypes = useMemo(() => {
    const rows = selectedInstitution?.fee_types ?? [];
    return rows.length ? rows : ['Tuition'];
  }, [selectedInstitution?.fee_types]);

  useEffect(() => {
    if (!feeTypes.length) return;
    if (!selectedFeeType || !feeTypes.includes(selectedFeeType)) {
      setSelectedFeeType(feeTypes[0]);
    }
  }, [feeTypes, selectedFeeType]);

  useEffect(() => {
    if (!selectedInstitution?.supports_student_name && studentName) {
      setStudentName('');
    }
    if (!selectedInstitution?.supports_program && program) {
      setProgram('');
    }
    if (!selectedInstitution?.supports_academic_session && academicSession) {
      setAcademicSession('');
    }
  }, [academicSession, program, selectedInstitution?.supports_academic_session, selectedInstitution?.supports_program, selectedInstitution?.supports_student_name, studentName]);

  const amountValue = useMemo(() => {
    const raw = customAmount.trim() !== '' ? customAmount : selectedQuickAmount ? String(selectedQuickAmount) : '0';
    return Number(raw || 0);
  }, [customAmount, selectedQuickAmount]);

  const amountRange = useMemo(
    () => ({
      min: Number(selectedInstitution?.min_amount ?? 0),
      max: Number(selectedInstitution?.max_amount ?? 0),
    }),
    [selectedInstitution?.max_amount, selectedInstitution?.min_amount],
  );

  const amountValidationMessage = useMemo(() => {
    if (!selectedInstitution || amountValue <= 0) return null;
    if (amountRange.min > 0 && amountValue < amountRange.min) {
      return `Minimum amount is ${formatCurrencyAmount(amountRange.min, 'BDT')}.`;
    }
    if (amountRange.max > 0 && amountValue > amountRange.max) {
      return `Maximum amount is ${formatCurrencyAmount(amountRange.max, 'BDT')}.`;
    }
    return null;
  }, [amountRange.max, amountRange.min, amountValue, selectedInstitution]);

  const quickAmountOptions = useMemo(() => {
    if (!selectedInstitution) return fallbackQuickAmounts;
    const filtered = fallbackQuickAmounts.filter((amount) => {
      if (amountRange.min > 0 && amount < amountRange.min) return false;
      if (amountRange.max > 0 && amount > amountRange.max) return false;
      return true;
    });
    return filtered.length ? filtered : [amountRange.min || 0].filter((value) => value > 0);
  }, [amountRange.max, amountRange.min, selectedInstitution]);

  useEffect(() => {
    if (!selectedInstitution) return;
    if (selectedQuickAmount && !quickAmountOptions.includes(selectedQuickAmount)) {
      setSelectedQuickAmount(quickAmountOptions[0] ?? null);
    }
  }, [quickAmountOptions, selectedInstitution, selectedQuickAmount]);

  const walletCard = catalogQuery.data?.source?.wallet ?? {};
  const walletCurrency = String(catalogQuery.data?.active_currency ?? walletCard?.currency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const walletBalance = formatCurrencyAmount(Number(walletCard?.available_balance ?? 0), walletCurrency as any);

  const recentPayments = useMemo<RecentEducationPayment[]>(() => {
    const rows = Array.isArray(catalogQuery.data?.recent_payments) ? catalogQuery.data.recent_payments : [];
    return rows.map((row: any) => ({
      reference: String(row?.reference ?? '').trim(),
      trx: String(row?.trx ?? '').trim(),
      institution: String(row?.institution ?? row?.meta?.institution ?? '').trim(),
      institution_id: String(row?.institution_id ?? row?.meta?.institution_id ?? '').trim(),
      fee_type: String(row?.fee_type ?? row?.meta?.fee_type ?? '').trim(),
      student_id: String(row?.student_id ?? row?.meta?.student_id ?? '').trim(),
      student_name: String(row?.student_name ?? row?.meta?.student_name ?? '').trim(),
      program: String(row?.program ?? row?.meta?.program ?? '').trim(),
      academic_session: String(row?.academic_session ?? row?.meta?.academic_session ?? '').trim(),
      payout_amount: Number(row?.payout_amount ?? row?.amount ?? 0),
      payout_currency: String(row?.payout_currency ?? 'BDT').trim().toUpperCase(),
      created_at_diff: String(row?.created_at_diff ?? '').trim(),
    }));
  }, [catalogQuery.data?.recent_payments]);

  const filteredInstitutions = useMemo(() => {
    const query = institutionQuery.trim().toLowerCase();
    if (!query) return institutions;
    return institutions.filter((item) => item.name.toLowerCase().includes(query) || String(item.location ?? '').toLowerCase().includes(query));
  }, [institutionQuery, institutions]);

  const canContinue = Boolean(selectedInstitution && selectedFeeType && studentId.trim() && amountValue > 0 && !amountValidationMessage);
  const loadError = catalogQuery.isError ? extractApiErrorMessage(catalogQuery.error, 'Failed to load Bangladesh education institutions.') : null;

  const applyRecentPayment = (item: RecentEducationPayment) => {
    setFormError(null);
    if (item.institution_id && institutions.some((institution) => institution.id === item.institution_id)) {
      setSelectedInstitutionId(item.institution_id);
    } else if (item.institution) {
      const match = institutions.find((institution) => institution.name.toLowerCase() === item.institution?.toLowerCase());
      if (match) setSelectedInstitutionId(match.id);
    }
    if (item.fee_type) setSelectedFeeType(item.fee_type);
    if (item.student_id) setStudentId(item.student_id);
    if (item.student_name) setStudentName(item.student_name);
    if (item.program) setProgram(item.program);
    if (item.academic_session) setAcademicSession(item.academic_session);
    const recentAmount = Number(item.payout_amount ?? 0);
    if (recentAmount > 0) {
      if (quickAmountOptions.includes(recentAmount)) {
        setSelectedQuickAmount(recentAmount);
        setCustomAmount('');
      } else {
        setSelectedQuickAmount(null);
        setCustomAmount(String(recentAmount));
      }
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Education Fee"
        subtitle="Bangladesh institutions only"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <Pressable style={styles.iconButton} onPress={() => navigation.navigate('EducationFeeHistoryScreen')}>
            <AppIcon ionicon="time-outline" size={18} color={colors.primary} />
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View>
              <Text style={styles.heroLabel}>Available Wallet Balance</Text>
              <Text style={styles.heroValue}>{walletBalance}</Text>
              <Text style={styles.heroCaption}>Education fee requests are submitted for institution finance processing.</Text>
            </View>
            <View style={styles.heroIcon}>
              <AppIcon ionicon="school-outline" size={20} color={colors.white} />
            </View>
          </View>
        </LinearGradient>

        {catalogQuery.isLoading ? (
          <Card>
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Loading Bangladesh institutions...</Text>
            </View>
          </Card>
        ) : null}
        {loadError ? (
          <Card>
            <Text style={styles.errorText}>{loadError}</Text>
          </Card>
        ) : null}
        {formError ? (
          <Card>
            <Text style={styles.errorText}>{formError}</Text>
          </Card>
        ) : null}

        <Card>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Institution</Text>
            <Pressable onPress={() => setInstitutionModalVisible(true)}>
              <Text style={styles.sectionAction}>Change</Text>
            </Pressable>
          </View>
          <Pressable style={styles.selectRow} onPress={() => setInstitutionModalVisible(true)}>
            <View style={[styles.institutionIcon, { backgroundColor: `${selectedInstitution?.color ?? colors.primary}1A`, borderColor: selectedInstitution?.color ?? colors.primary }]}>
              <AppIcon ionicon="school-outline" size={18} color={selectedInstitution?.color ?? colors.primary} />
            </View>
            <View style={styles.selectInfo}>
              <Text style={styles.selectValue}>{selectedInstitution?.name ?? 'Select institution'}</Text>
              <Text style={styles.selectHint}>{selectedInstitution?.location ?? 'Bangladesh'}</Text>
            </View>
            <AppIcon ionicon="chevron-down" size={18} color={colors.body} />
          </Pressable>
          {selectedInstitution?.field_hint ? <Text style={styles.helperText}>{selectedInstitution.field_hint}</Text> : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Student Details</Text>
          <Input
            label={selectedInstitution?.account_label || 'Student ID'}
            placeholder={selectedInstitution?.account_placeholder || 'Enter student ID'}
            value={studentId}
            onChangeText={setStudentId}
          />
          {selectedInstitution?.supports_student_name ? (
            <Input label="Student Name" placeholder="Enter student name" value={studentName} onChangeText={setStudentName} />
          ) : null}
          {selectedInstitution?.supports_program ? (
            <Input label="Program / Department" placeholder="Enter program or department" value={program} onChangeText={setProgram} />
          ) : null}
          {selectedInstitution?.supports_academic_session ? (
            <Input label="Academic Session" placeholder="Example: Spring 2026" value={academicSession} onChangeText={setAcademicSession} />
          ) : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Fee Type</Text>
          <View style={styles.chipRow}>
            {feeTypes.map((type) => (
              <Chip key={type} label={type} selected={selectedFeeType === type} onPress={() => setSelectedFeeType(type)} />
            ))}
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Fee Amount</Text>
          <Text style={styles.mutedLabel}>Institution receives BDT</Text>
          <View style={styles.chipRow}>
            {quickAmountOptions.map((amount) => (
              <Chip
                key={amount}
                label={formatCurrencyAmount(amount, 'BDT')}
                selected={selectedQuickAmount === amount && !customAmount}
                onPress={() => {
                  setFormError(null);
                  setSelectedQuickAmount(amount);
                  setCustomAmount('');
                }}
              />
            ))}
          </View>
          <Input
            label="Custom Amount"
            placeholder="Enter amount in BDT"
            keyboardType="numeric"
            value={customAmount}
            onChangeText={(value) => {
              setFormError(null);
              setCustomAmount(value);
              if (value.trim() !== '') setSelectedQuickAmount(null);
            }}
            errorText={amountValidationMessage ?? undefined}
            helperText={selectedInstitution ? `Allowed range: ${formatCurrencyAmount(amountRange.min || 0, 'BDT')} - ${formatCurrencyAmount(amountRange.max || 0, 'BDT')}` : undefined}
          />
        </Card>

        {selectedInstitution ? (
          <Card>
            <Text style={styles.sectionTitle}>Processing Rules</Text>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Service Fee</Text>
              <Text style={styles.summaryValue}>{formatCurrencyAmount(selectedInstitution.fee_bdt ?? 0, 'BDT')}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Workflow</Text>
              <Text style={styles.summaryValue}>Submitted for processing</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Settlement ETA</Text>
              <Text style={styles.summaryValue}>{selectedInstitution.settlement_eta || 'Processing within 2 hours'}</Text>
            </View>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Recent Payments</Text>
          {recentPayments.length > 0 ? (
            recentPayments.map((payment) => (
              <ListItem
                key={payment.reference || payment.trx || `${payment.institution}-${payment.student_id}`}
                title={payment.institution || 'Institution'}
                subtitle={`${payment.fee_type || 'Education Fee'} | ${payment.student_id || 'Student ID unavailable'}`}
                right="Use"
                onPress={() => applyRecentPayment(payment)}
              />
            ))
          ) : (
            <Text style={styles.helperText}>Your recent education fee requests will appear here.</Text>
          )}
        </Card>

        <Button
          label="Continue to Review"
          disabled={!canContinue}
          onPress={() => {
            if (amountValidationMessage) {
              setFormError(amountValidationMessage);
              return;
            }
            setFormError(null);
            navigation.navigate('EducationFeeReviewScreen', {
              institution: selectedInstitution,
              feeType: selectedFeeType,
              amount: amountValue,
              studentId: studentId.trim(),
              studentName: selectedInstitution?.supports_student_name ? studentName.trim() || undefined : undefined,
              program: selectedInstitution?.supports_program ? program.trim() || undefined : undefined,
              academicSession: selectedInstitution?.supports_academic_session ? academicSession.trim() || undefined : undefined,
            });
          }}
        />
      </ScrollView>

      <Modal transparent visible={institutionModalVisible} animationType="slide" onRequestClose={() => setInstitutionModalVisible(false)}>
        <Pressable style={styles.modalOverlay} onPress={() => setInstitutionModalVisible(false)}>
          <Pressable style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Select Institution</Text>
            <Input label="Search" placeholder="Search by name or city" value={institutionQuery} onChangeText={setInstitutionQuery} />
            <ScrollView style={styles.modalList} showsVerticalScrollIndicator={false}>
              {filteredInstitutions.map((institution) => {
                const selected = institution.id === selectedInstitutionId;
                return (
                  <ListItem
                    key={institution.id}
                    title={institution.name}
                    subtitle={institution.location || 'Bangladesh'}
                    left={
                      <View style={[styles.institutionIcon, { backgroundColor: `${institution.color ?? colors.primary}1A`, borderColor: institution.color ?? colors.primary }]}>
                        <AppIcon ionicon="school-outline" size={16} color={institution.color ?? colors.primary} />
                      </View>
                    }
                    right={selected ? <AppIcon ionicon="checkmark-circle" size={18} color={colors.primary} /> : undefined}
                    onPress={() => {
                      setSelectedInstitutionId(institution.id);
                      setInstitutionModalVisible(false);
                    }}
                  />
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;
type ThemeShadows = typeof import('../../../components/ui/theme').lightShadows;

const createStyles = (colors: ThemeColors, isDark: boolean, shadows: ThemeShadows) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
    heroCard: { borderRadius: 20, padding: spacing.l, marginBottom: spacing.m },
    heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.m },
    heroLabel: { fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.85)' },
    heroValue: { marginTop: spacing.xs, fontFamily: fonts.bold, fontSize: 24, color: colors.white },
    heroCaption: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.82)', maxWidth: 230 },
    heroIcon: {
      width: 52,
      height: 52,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.22)',
      backgroundColor: 'rgba(255,255,255,0.1)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.s },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.s },
    sectionAction: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
    helperText: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    errorText: { fontFamily: fonts.bold, fontSize: 12, color: colors.danger },
    selectRow: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 14,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
      ...shadows.soft,
    },
    institutionIcon: {
      width: 36,
      height: 36,
      borderRadius: 12,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.s,
    },
    selectInfo: { flex: 1, minWidth: 0 },
    selectValue: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    selectHint: { marginTop: 2, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap' },
    mutedLabel: { marginBottom: spacing.s, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
    },
    summaryLabel: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: colors.body },
    summaryValue: { flexShrink: 1, marginLeft: spacing.s, textAlign: 'right', fontFamily: fonts.bold, fontSize: 13, color: colors.text },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
    modalSheet: { backgroundColor: colors.surface, padding: spacing.m, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '80%' },
    modalHandle: { alignSelf: 'center', width: 48, height: 4, borderRadius: 999, backgroundColor: isDark ? colors.border : colors.borderLight, marginBottom: spacing.m },
    modalTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.text, marginBottom: spacing.m },
    modalList: { marginTop: spacing.s },
  });
