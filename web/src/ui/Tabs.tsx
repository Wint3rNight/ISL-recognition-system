import { NavLink } from 'react-router'

export interface TabItem {
  to: string
  label: string
}

// A row of links between the pages of one section. The current one is marked with aria-current="page".
export function Tabs({ items, label }: { items: TabItem[]; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1">
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} end className="tab">
          {item.label}
        </NavLink>
      ))}
    </nav>
  )
}
