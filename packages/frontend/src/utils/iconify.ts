import { getIconData, iconToHTML, iconToSVG } from '@iconify/utils';
import { addCollection } from '@iconify/vue/offline';
import faRegular from '@iconify-json/fa-regular/icons.json';
import faSolid from '@iconify-json/fa-solid/icons.json';

type IconCollection = Parameters<typeof addCollection>[0];

const aliases: Record<string, string> = {
  close: 'times',
  scissors: 'cut',
};

export function registerIcons() {
  addCollection(faSolid as IconCollection);
  addCollection(faRegular as IconCollection);
}

export function normalizeIconName(icon: string): string {
  const value = icon.trim();
  if (value.includes(':')) return value;

  const tokens = value.split(/\s+/);
  const name = tokens.find(token => token.startsWith('fa-'));
  if (!name) return value;

  const iconName = aliases[name.slice(3)] ?? name.slice(3);
  const prefix = tokens.includes('far') ? 'fa-regular' : 'fa-solid';
  return `${prefix}:${iconName}`;
}

export function renderIconSvg(icon: string): string {
  const [prefix, name] = normalizeIconName(icon).split(':');
  const collection = (prefix === 'fa-regular' ? faRegular : faSolid) as IconCollection;
  const data = getIconData(collection, name);
  if (!data) return '';

  const { body, attributes } = iconToSVG(data, { width: '1em', height: '1em' });
  return iconToHTML(body, { ...attributes, style: 'display:inline-block;vertical-align:baseline;' });
}
