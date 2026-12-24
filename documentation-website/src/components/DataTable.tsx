import React from 'react';

interface DataTableProps {
  headers: string[];
  rows: React.ReactNode[][];
}

export const DataTable: React.FC<DataTableProps> = ({ headers, rows }) => {
  return (
    <div className="my-5 overflow-x-auto rounded-xl border border-[#26262C]">
      <table className="w-full text-left border-collapse text-[15px]">
        <thead>
          <tr className="bg-[#121215] border-b border-[#26262C]">
            {headers.map((header) => (
              <th
                key={header}
                className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#26262C] bg-[#0B0B0D]">
          {rows.map((row, rIdx) => (
            <tr
              key={rIdx}
              className="hover:bg-[#17171B] transition-colors"
            >
              {row.map((cell, cIdx) => (
                <td
                  key={cIdx}
                  className="px-4 py-3 text-[#D4D4D8] align-top leading-6"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
