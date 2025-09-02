import React, { useState } from "react";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  children,
}) => {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  // Extract script text from children (assumes <pre> is used for script)
  let scriptText = "";
  if (children && typeof children === "object") {
    // Try to find <pre> and extract its text
    React.Children.forEach(children, (child: any) => {
      if (
        child &&
        child.type === "pre" &&
        typeof child.props.children === "string"
      ) {
        scriptText = child.props.children;
      }
    });
    // If not found, fallback to string children
    if (!scriptText && typeof children === "string") {
      scriptText = children;
    }
  } else if (typeof children === "string") {
    scriptText = children;
  }

  const handleCopy = () => {
    if (scriptText) {
      navigator.clipboard.writeText(scriptText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    }
  };

  const handleDownload = () => {
    if (scriptText) {
      const blob = new Blob([scriptText], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "automation-script.txt";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 100);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-40">
      <div className="bg-white rounded-lg shadow-lg max-w-6xl w-full p-6 relative">
        <button
          className="absolute top-2 right-2 text-gray-500 hover:text-gray-700 text-xl font-bold"
          onClick={onClose}
          aria-label="Close"
        >
          &times;
        </button>
        <div className="flex items-center mb-4">
          {title && <div className="font-bold text-lg">{title}</div>}
          <div className="ml-60 flex gap-2">
            <button
              className="px-3 py-1 bg-blue-600 ml-60 text-white rounded font-bold hover:bg-blue-700 transition"
              onClick={handleCopy}
            >
              {copied ? "Copied!" : "Copy Script"}
            </button>
            <button
              className="px-3 py-1 bg-green-600 text-white rounded font-bold hover:bg-green-700 transition"
              onClick={handleDownload}
            >
              Download Script
            </button>
          </div>
        </div>
        <div className="overflow-auto max-h-[60vh]">{children}</div>
      </div>
    </div>
  );
};
