import React, { useState } from 'react';

export interface TabItem {
  id: string;
  label: string;
  content: React.ReactNode;
}

interface TabsProps {
  items: TabItem[];
}

export const Tabs: React.FC<TabsProps> = ({ items }) => {
  const [activeId, setActiveId] = useState(items[0]?.id ?? '');
  const active = items.find((i) => i.id === activeId) ?? items[0];

  return (
    <div className="my-5 rounded-xl border border-[#26262C] bg-[#121215] overflow-hidden">
      <div className="flex items-center gap-1 px-3 pt-2.5 border-b border-[#26262C] overflow-x-auto">
        {items.map((item) => {
          const isActive = item.id === active?.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveId(item.id)}
              className={`px-3 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'border-[#F3F3F1] text-zinc-200 bg-[#17171B]'
                  : 'border-transparent text-[#A1A1AA] hover:text-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      <div className="p-4">{active?.content}</div>
    </div>
  );
};
