/**
 * Layout hook - resolves the responsive facts every screen shares from the
 * window width: whether the wide composition applies, the gutter, and the
 * width the capped container actually has.
 */
import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { layout, space } from '../constants/colors';

export interface LayoutResult {
  /** Tabs sit in the masthead and lists take two columns */
  isWide: boolean;
  /** Horizontal padding of the container */
  gutter: number;
  /** Inner width of the capped, centred container */
  contentWidth: number;
  /** Columns of an article list */
  columns: 1 | 2;
  /** Gap between list columns */
  columnGap: number;
  /** Width of one item in an article list */
  itemWidth: number | undefined;
  /** Style of the capped, centred container */
  container: {
    width: '100%';
    maxWidth: number;
    alignSelf: 'center';
    paddingHorizontal: number;
  };
}

export function useLayout(): LayoutResult {
  const { width } = useWindowDimensions();

  return useMemo<LayoutResult>(() => {
    const isWide = width >= layout.wide;
    const gutter = isWide ? space.xl : width >= 600 ? space.lg : space.md;
    const contentWidth = Math.min(width, layout.container) - gutter * 2;
    const columnGap = space.xl;
    return {
      isWide,
      gutter,
      contentWidth,
      columns: isWide ? 2 : 1,
      columnGap,
      itemWidth: isWide
        ? Math.floor((contentWidth - columnGap) / 2)
        : undefined,
      container: {
        width: '100%',
        maxWidth: layout.container,
        alignSelf: 'center',
        paddingHorizontal: gutter,
      },
    };
  }, [width]);
}
