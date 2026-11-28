"use client";

import Link from "next/link";
import { useLayoutEffect, useState } from "react";
import styles from "./SegmentedLinks.module.css";

type Item = { label: string; href: string };

/**
 * A segmented switch whose highlight slides between options (List | Board). Each option is a link,
 * so the view stays in the URL; the highlight moves on click, before the page arrives.
 */
export const SegmentedLinks = ({ items, active, label }: { items: Item[]; active: number; label: string }) => {
  const [current, setCurrent] = useState(active);

  // Follow the URL (back/forward) as well as clicks.
  useLayoutEffect(() => setCurrent(active), [active]);

  return (
    <nav className={styles.switch} aria-label={label} style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      <span className={styles.thumb} style={{ transform: `translateX(${current * 100}%)`, width: `calc((100% - 4px) / ${items.length})` }} aria-hidden />
      {items.map((item, i) => (
        <Link
          key={item.href}
          href={item.href}
          scroll={false}
          className={styles.option}
          aria-current={i === current ? "page" : undefined}
          onClick={(event) => {
            if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) setCurrent(i);
          }}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
};
