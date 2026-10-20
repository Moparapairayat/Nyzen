import React from 'react';
import { Image, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Polygon, Stop } from 'react-native-svg';
import { userImages } from '../../../assets/userImages';

/**
 * The marks of the networks and coins on the USDT deposit screens, drawn here so they stay sharp
 * at any size and need no image files. Simplified, recognisable versions of each brand's mark.
 */

type MarkProps = { size?: number };

function TronMark({ size = 40 }: MarkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Circle cx={20} cy={20} r={20} fill="#EB0029" />
      <Path d="M11 11.5 L30.5 15.2 L19.6 30.5 Z" fill="none" stroke="#FFFFFF" strokeWidth={2} strokeLinejoin="round" />
      <Path d="M11 11.5 L21.4 19.4 L19.6 30.5 M21.4 19.4 L30.5 15.2" fill="none" stroke="#FFFFFF" strokeWidth={1.6} strokeLinejoin="round" />
    </Svg>
  );
}

function BnbMark({ size = 40 }: MarkProps) {
  const diamond = (cx: number, cy: number, r: number) => `${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Circle cx={20} cy={20} r={20} fill="#F3BA2F" />
      <Polygon points={diamond(20, 20, 3.4)} fill="#FFFFFF" />
      <Polygon points={diamond(20, 12.2, 3)} fill="#FFFFFF" />
      <Polygon points={diamond(20, 27.8, 3)} fill="#FFFFFF" />
      <Polygon points={diamond(12.2, 20, 3)} fill="#FFFFFF" />
      <Polygon points={diamond(27.8, 20, 3)} fill="#FFFFFF" />
    </Svg>
  );
}

function SolanaMark({ size = 40 }: MarkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Defs>
        <LinearGradient id="sol" x1="0" y1="1" x2="1" y2="0">
          <Stop offset="0" stopColor="#9945FF" />
          <Stop offset="1" stopColor="#14F195" />
        </LinearGradient>
      </Defs>
      <Circle cx={20} cy={20} r={20} fill="#10141F" />
      <Path d="M13.5 12.5 H29 L26.5 15.3 H11 Z" fill="url(#sol)" />
      <Path d="M11 18.6 H26.5 L29 21.4 H13.5 Z" fill="url(#sol)" />
      <Path d="M13.5 24.7 H29 L26.5 27.5 H11 Z" fill="url(#sol)" />
    </Svg>
  );
}

function PolygonMark({ size = 40 }: MarkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Circle cx={20} cy={20} r={20} fill="#8247E5" />
      <Path
        d="M24.6 15.6 L21 13.5 L17.4 15.6 V19.8 L21 21.9 L24.6 19.8 Z M15.4 20.2 L11.8 22.3 V26.5 L15.4 28.6 L19 26.5 V22.3 Z M21 21.9 L19 22.3 M24.6 19.8 L28.2 17.7 V13.5 L24.6 11.4 L21 13.5"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function EthereumMark({ size = 40 }: MarkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Circle cx={20} cy={20} r={20} fill="#627EEA" />
      <Polygon points="20,7 12.2,20.3 20,24.8 27.8,20.3" fill="#FFFFFF" />
      <Polygon points="20,7 12.2,20.3 20,17" fill="#FFFFFF" opacity={0.75} />
      <Polygon points="20,26.4 12.2,21.9 20,33 27.8,21.9" fill="#FFFFFF" />
      <Polygon points="20,26.4 12.2,21.9 20,33" fill="#FFFFFF" opacity={0.75} />
    </Svg>
  );
}

function ArbitrumMark({ size = 40 }: MarkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Circle cx={20} cy={20} r={20} fill="#213147" />
      <Polygon points="20,7.5 30.8,13.75 30.8,26.25 20,32.5 9.2,26.25 9.2,13.75" fill="none" stroke="#9DCCED" strokeWidth={1.8} strokeLinejoin="round" />
      <Path d="M15.2 26.5 L20.6 13.2 H23 L17.6 26.5 Z" fill="#FFFFFF" />
      <Path d="M20.4 26.5 L24.2 17.2 L26.4 22.6 L24.8 26.5 Z" fill="#28A0F0" />
    </Svg>
  );
}

function BaseMark({ size = 40 }: MarkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Circle cx={20} cy={20} r={20} fill="#0052FF" />
      <Path d="M20 31 A11 11 0 1 0 9.1 18.7 H24.5 V21.3 H9.1 A11 11 0 0 0 20 31 Z" fill="#FFFFFF" />
    </Svg>
  );
}

function OptimismMark({ size = 40 }: MarkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Circle cx={20} cy={20} r={20} fill="#FF0420" />
      <Circle cx={14.2} cy={20} r={4.4} fill="none" stroke="#FFFFFF" strokeWidth={2.4} />
      <Path d="M23 25.2 V14.8 H26.6 A3.1 3.1 0 0 1 26.6 21 H23" fill="none" stroke="#FFFFFF" strokeWidth={2.4} strokeLinejoin="round" />
    </Svg>
  );
}

function AvalancheMark({ size = 40 }: MarkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Circle cx={20} cy={20} r={20} fill="#E84142" />
      <Path d="M18.4 10.6 C19.1 9.4 20.9 9.4 21.6 10.6 L22.7 12.6 L15.4 26.6 C15 27.4 14.2 27.9 13.3 27.9 H10.9 C9.7 27.9 9 26.7 9.6 25.6 Z" fill="#FFFFFF" />
      <Path d="M24.7 16.4 C25.3 15.3 26.9 15.3 27.5 16.4 L30.6 22 C31.1 23 30.4 24.3 29.2 24.3 H23 C21.8 24.3 21.1 23 21.7 22 Z" fill="#FFFFFF" transform="translate(0 3.6)" />
    </Svg>
  );
}

function PlasmaMark({ size = 40 }: MarkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Defs>
        <LinearGradient id="plasma" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#7CF7C8" />
          <Stop offset="1" stopColor="#1EC7A0" />
        </LinearGradient>
      </Defs>
      <Circle cx={20} cy={20} r={20} fill="#0D1F1A" />
      <Path d="M14 29.5 V10.5 H21.6 C25.5 10.5 28 12.9 28 16.4 C28 19.9 25.5 22.3 21.6 22.3 H18 V29.5 Z M18 18.8 H21.2 C23 18.8 24 17.9 24 16.4 C24 14.9 23 14 21.2 14 H18 Z" fill="url(#plasma)" />
    </Svg>
  );
}

function UsdcMark({ size = 40 }: MarkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Circle cx={20} cy={20} r={20} fill="#2775CA" />
      <Circle cx={20} cy={20} r={11.5} fill="none" stroke="#FFFFFF" strokeWidth={1.8} />
      <Path
        d="M23.2 16.8 C22.7 15.4 21.5 14.8 20 14.8 C18.2 14.8 16.9 15.8 16.9 17.2 C16.9 20.6 23.3 19 23.3 22.6 C23.3 24.1 21.9 25.2 20 25.2 C18.3 25.2 17 24.4 16.6 22.9 M20 12.8 V14.8 M20 25.2 V27.2"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={1.9}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** A network's mark by its code (TRC20, BEP20, SOL, ETHEREUM, ...), or a neutral disc for one not known. */
export function NetworkMark({ code, size = 40 }: { code: string; size?: number }) {
  switch (code.toUpperCase()) {
    case 'TRC20':
      return <TronMark size={size} />;
    case 'BEP20':
      return <BnbMark size={size} />;
    case 'SOL':
      return <SolanaMark size={size} />;
    case 'POLYGON':
      return <PolygonMark size={size} />;
    case 'ETHEREUM':
      return <EthereumMark size={size} />;
    case 'ARBITRUM':
      return <ArbitrumMark size={size} />;
    case 'BASE':
      return <BaseMark size={size} />;
    case 'OPTIMISM':
      return <OptimismMark size={size} />;
    case 'AVALANCHE':
      return <AvalancheMark size={size} />;
    case 'PLASMA':
      return <PlasmaMark size={size} />;
    default:
      return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#8A97A6' }} />;
  }
}

/** A coin's mark: USDT or USDC. */
export function CoinMark({ coin, size = 40 }: { coin: 'USDT' | 'USDC'; size?: number }) {
  if (coin === 'USDC') return <UsdcMark size={size} />;
  return <Image source={userImages.tetherMark} style={{ width: size, height: size, borderRadius: size / 2 }} />;
}
