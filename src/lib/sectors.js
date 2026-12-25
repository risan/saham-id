// The icon and the color of each sector, and a short name for the two that do not fit in the strip. A stock without a sector gets the last one.
export const SECTORS = [
  { name: 'Energi', icon: 'zap', tone: 'other' },
  { name: 'Barang Baku', icon: 'pickaxe', tone: 'protected' },
  { name: 'Perindustrian', icon: 'factory', tone: 'equity' },
  { name: 'Barang Konsumen Primer', shortName: 'Konsumen Primer', icon: 'shopping-basket', tone: 'money' },
  { name: 'Barang Konsumen Non-Primer', shortName: 'Konsumen Non-Primer', icon: 'shopping-bag', tone: 'mixed' },
  { name: 'Kesehatan', icon: 'heart-pulse', tone: 'equity' },
  { name: 'Keuangan', icon: 'landmark', tone: 'bond' },
  { name: 'Properti & Real Estat', icon: 'building-2', tone: 'other' },
  { name: 'Teknologi', icon: 'cpu', tone: 'mixed' },
  { name: 'Infrastruktur', icon: 'radio-tower', tone: 'global' },
  { name: 'Transportasi & Logistik', icon: 'truck', tone: 'money' },
];

const NO_SECTOR = { icon: 'chart-candlestick', tone: 'protected' };

export const sectorLook = (name) => SECTORS.find((sector) => sector.name === name) ?? NO_SECTOR;
