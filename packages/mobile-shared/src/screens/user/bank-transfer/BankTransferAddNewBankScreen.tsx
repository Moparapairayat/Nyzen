import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type Bank = {
  name?: string;
  code?: string;
  countryCode?: string;
  swiftCode?: string;
};

export function BankTransferAddNewBankScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const selectedBank: Bank = route.params?.bank ?? {};
  const [bankName, setBankName] = useState(selectedBank.name ?? '');
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [routingNumber, setRoutingNumber] = useState('');
  const [swiftCode, setSwiftCode] = useState(selectedBank.swiftCode ?? '');
  const [nickname, setNickname] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (payload: Record<string, any>) => userService.createBankTransferBeneficiary(payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['bank-transfer-beneficiaries'] }),
        queryClient.invalidateQueries({ queryKey: ['bank-transfer-create'] }),
      ]);
      if (navigation.canGoBack()) navigation.goBack();
    },
    onError: (error: any) => {
      setErrorText(extractApiErrorMessage(error, 'Failed to save beneficiary.'));
    },
  });

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Add Bank Account"
        subtitle="Save a beneficiary for quick transfers"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Input label="Bank Name" placeholder="Enter bank name" value={bankName} onChangeText={setBankName} />
          <Input label="Account Name" placeholder="Enter account name" value={accountName} onChangeText={setAccountName} />
          <Input label="Account Number" placeholder="Enter account number" keyboardType="numeric" value={accountNumber} onChangeText={setAccountNumber} />
          <Input label="Routing / Sort Code (Optional)" placeholder="Enter routing number" value={routingNumber} onChangeText={setRoutingNumber} />
          <Input label="SWIFT Code (Optional)" placeholder="Enter SWIFT code" value={swiftCode} onChangeText={setSwiftCode} />
          <Input label="Nickname (Optional)" placeholder="e.g. Payroll Bank" value={nickname} onChangeText={setNickname} />
          {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
          <Button
            label={mutation.isPending ? 'Saving...' : 'Save'}
            disabled={mutation.isPending || !bankName.trim() || !accountName.trim() || !accountNumber.trim()}
            onPress={() => {
              setErrorText(null);
              mutation.mutate({
                beneficiary_name: nickname.trim() || accountName.trim(),
                nickname: nickname.trim() || undefined,
                account_name: accountName.trim(),
                bank_name: bankName.trim(),
                account_number: accountNumber.trim(),
                routing_number: routingNumber.trim() || undefined,
                swift_code: swiftCode.trim() || undefined,
                bank_code: selectedBank.code ?? undefined,
                country_code: selectedBank.countryCode ?? undefined,
              });
            }}
          />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
    errorText: { marginTop: spacing.s, marginBottom: spacing.s, fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
  });

