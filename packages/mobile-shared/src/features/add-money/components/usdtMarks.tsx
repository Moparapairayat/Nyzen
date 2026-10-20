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

/** A network's mark by its code (TRC20, BEP20, SOL, POLYGON), or a neutral disc for one not known. */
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
    default:
      return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#8A97A6' }} />;
  }
}

/** A coin's mark: USDT or USDC. */
export function CoinMark({ coin, size = 40 }: { coin: 'USDT' | 'USDC'; size?: number }) {
  if (coin === 'USDC') return <UsdcMark size={size} />;
  return <Image source={userImages.tetherMark} style={{ width: size, height: size, borderRadius: size / 2 }} />;
}
