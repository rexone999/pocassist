// // import React from "react";

// // interface TableProps {
// //   data: Array<Record<string, any>>;
// // }

// // export const Table: React.FC<TableProps> = ({ data }) => {
// //   if (!data || data.length === 0) return <div>No data to display.</div>;
// //   const columns = Object.keys(data[0]);

// //   return (
// //     <div className="overflow-x-auto">
// //       <table className="min-w-full w-1/3 border border-gray-300 rounded">
// //         <thead>
// //           <tr>
// //             {columns.map((col) => (
// //               <th
// //                 key={col}
// //                 className="px-3 py-2 border-b bg-gray-100 text-left text-xs font-semibold"
// //               >
// //                 {col}
// //               </th>
// //             ))}
// //           </tr>
// //         </thead>
// //         <tbody>
// //           {data.map((row, idx) => (
// //             <tr key={idx} className="hover:bg-gray-50">
// //               {columns.map((col) => (
// //                 <td key={col} className="px-3 py-2 border-b text-xs">
// //                   {typeof row[col] === "object"
// //                     ? JSON.stringify(row[col])
// //                     : row[col]}
// //                 </td>
// //               ))}
// //             </tr>
// //           ))}
// //         </tbody>
// //       </table>
// //     </div>
// //   );
// // };

// // import React, { useRef } from "react";

// // interface TableProps {
// //   data: Array<Record<string, any>>;
// // }

// // function arrayToCsv(data: Array<Record<string, any>>): string {
// //   if (!data || data.length === 0) return "";
// //   const columns = Object.keys(data[0]);
// //   const escape = (val: any) =>
// //     `"${String(val).replace(/"/g, '""').replace(/\n/g, " ")}"`;
// //   const header = columns.map(escape).join(",");
// //   const rows = data.map((row) =>
// //     columns.map((col) => escape(row[col])).join(",")
// //   );
// //   return [header, ...rows].join("\r\n");
// // }

// // export const Table: React.FC<TableProps> = ({ data }) => {
// //   const csvRef = useRef<string>("");

// //   if (!data || data.length === 0) return <div>No data to display.</div>;
// //   const columns = Object.keys(data[0]);
// //   csvRef.current = arrayToCsv(data);

// //   function handleDownload() {
// //     const blob = new Blob([csvRef.current], { type: "text/csv" });
// //     const url = URL.createObjectURL(blob);
// //     const a = document.createElement("a");
// //     a.href = url;
// //     a.download = "test-cases.csv";
// //     document.body.appendChild(a);
// //     a.click();
// //     setTimeout(() => {
// //       document.body.removeChild(a);
// //       URL.revokeObjectURL(url);
// //     }, 100);
// //   }

// //   return (
// //     <div className="overflow-x-auto">
// //       <table className="min-w-full border border-gray-300 rounded">
// //         <thead>
// //           <tr>
// //             {columns.map((col) => (
// //               <th
// //                 key={col}
// //                 className="px-3 py-2 border-b bg-gray-100 text-left text-sm font-semibold"
// //               >
// //                 {col}
// //               </th>
// //             ))}
// //           </tr>
// //         </thead>
// //         <tbody>
// //           {data.map((row, idx) => (
// //             <tr key={idx} className="hover:bg-gray-50">
// //               {columns.map((col) => (
// //                 <td key={col} className="px-3 py-2 border-b text-sm">
// //                   {typeof row[col] === "object"
// //                     ? JSON.stringify(row[col])
// //                     : row[col]}
// //                 </td>
// //               ))}
// //             </tr>
// //           ))}
// //         </tbody>
// //       </table>
// //       <div className="mt-2 flex justify-end">
// //         <button
// //           onClick={handleDownload}
// //           className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 text-sm"
// //         >
// //           Download CSV
// //         </button>
// //       </div>
// //     </div>
// //   );
// // };

import React, { useRef, useState } from "react";
import * as XLSX from "xlsx";

interface TableProps {
  data: Array<Record<string, any>>;
  columnWidths?: Array<string>;
}

// Helper to format row data for clipboard
function formatRowForClipboard(row: Record<string, any>): string {
  return Object.entries(row)
    .map(
      ([key, value]) =>
        `${key} - ${typeof value === "object" ? JSON.stringify(value) : value}`
    )
    .join("\n");
}

export const Table: React.FC<TableProps> = ({ data, columnWidths }) => {
  const csvRef = useRef<string>("");
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  if (!data || data.length === 0) return <div>No data to display.</div>;
  const columns = Object.keys(data[0]);

  function handleDownload() {
    // Create a new workbook and a new worksheet
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(data);

    // Set column widths if provided
    if (columnWidths) {
      const wscols = columnWidths.map((width) => ({ wpx: parseInt(width) }));
      ws["!cols"] = wscols; // Assign column widths to the worksheet
    }

    // Append the worksheet to the workbook
    XLSX.utils.book_append_sheet(wb, ws, "Sheet1");

    // Generate a file and trigger download
    XLSX.writeFile(wb, "test-cases.xlsx");
  }

  async function handleCopy(row: Record<string, any>, idx: number) {
    const formatted = formatRowForClipboard(row);
    try {
      await navigator.clipboard.writeText(formatted);
    } catch (err) {
      // fallback for older browsers
      const textarea = document.createElement("textarea");
      textarea.value = formatted;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1500);
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full border border-gray-300 rounded">
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col}
                className="px-3 py-2 border-b bg-gray-100 text-left text-sm font-semibold"
              >
                {col.toUpperCase()}
              </th>
            ))}
            <th className="px-3 py-2 border-b bg-gray-100 text-left text-sm font-semibold">
              Copy
            </th>
          </tr>
        </thead>
        <tbody>
          {data.map((row, idx) => (
            <tr key={idx} className="hover:bg-gray-50">
              {columns.map((col) => (
                <td key={col} className="px-3 py-2 border-b text-sm">
                  {typeof row[col] === "object"
                    ? JSON.stringify(row[col])
                    : row[col]}
                </td>
              ))}
              <td className="px-3 py-2 border-b text-sm">
                <button
                  onClick={() => handleCopy(row, idx)}
                  className="px-2 py-1 bg-gray-200 rounded hover:bg-blue-200 text-xs"
                  title="Copy row to clipboard"
                  disabled={copiedIdx === idx}
                >
                  {copiedIdx === idx ? "Copied" : "Copy"}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex justify-end">
        <button
          onClick={handleDownload}
          className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 text-sm"
        >
          Download Excel
        </button>
      </div>
    </div>
  );
};
