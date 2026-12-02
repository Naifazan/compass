import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react';
import { HelpTooltip } from './HelpTooltip';

export interface DropdownOption {
  value: string;
  label: string;
  count?: number;
}

interface MultiSelectDropdownProps {
  label?: string;
  instruction?: string;
  helpText?: string;
  options: Array<string | DropdownOption>;
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  multiple?: boolean;
  allowCustom?: boolean;
  compact?: boolean;
  className?: string;
}

export const MultiSelectDropdown: React.FC<MultiSelectDropdownProps> = ({
  label,
  instruction,
  helpText,
  options,
  selected,
  onChange,
  placeholder = 'Select options...',
  multiple = true,
  allowCustom = false,
  compact = false,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [customInput, setCustomInput] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const normalizedOptions: DropdownOption[] = (options || [])
    .filter((opt) => opt !== null && opt !== undefined)
    .map((opt) => {
      if (typeof opt === 'string' || typeof opt === 'number') {
        const str = String(opt);
        return { value: str, label: str };
      }
      if (typeof opt === 'object') {
        const val =
          opt.value !== undefined && opt.value !== null
            ? typeof opt.value === 'object'
              ? JSON.stringify(opt.value)
              : String(opt.value)
            : '';
        const lbl =
          opt.label !== undefined && opt.label !== null
            ? typeof opt.label === 'object'
              ? (opt.label as any)?.label || (opt.label as any)?.name || JSON.stringify(opt.label)
              : String(opt.label)
            : val;
        return {
          value: val || lbl,
          label: lbl || val,
          count: typeof opt.count === 'number' ? opt.count : undefined,
        };
      }
      const str = String(opt ?? '');
      return { value: str, label: str };
    });

  const safeSelected: string[] = Array.isArray(selected)
    ? selected
        .filter((s) => s !== null && s !== undefined)
        .map((s) => {
          if (typeof s === 'string') return s;
          if (typeof s === 'number') return String(s);
          if (typeof s === 'object') {
            return (s as any).label || (s as any).value || (s as any).name || (s as any).title || JSON.stringify(s);
          }
          return String(s);
        })
        .filter(Boolean)
    : [];

  // Merge any selected values not in base options so custom/imported items always show
  const optionValues = new Set(normalizedOptions.map((o) => String(o?.value ?? '')));
  const mergedOptions: DropdownOption[] = [
    ...normalizedOptions,
    ...safeSelected
      .filter((s) => !optionValues.has(s))
      .map((s) => ({ value: s, label: s })),
  ];

  const searchLower = String(search || '').trim().toLowerCase();
  const filtered = mergedOptions.filter((o) => {
    const labelStr = typeof o?.label === 'string' ? o.label : String(o?.label ?? '');
    return labelStr.toLowerCase().includes(searchLower);
  });

  const toggleValue = (val: string) => {
    if (!multiple) {
      if (safeSelected.includes(val)) {
        onChange([]);
      } else {
        onChange([val]);
      }
      setOpen(false);
      return;
    }
    if (safeSelected.includes(val)) {
      onChange(safeSelected.filter((v) => v !== val));
    } else {
      onChange([...safeSelected, val]);
    }
  };

  const handleAddCustom = () => {
    const trimmed = customInput.trim();
    if (!trimmed) return;
    if (!safeSelected.includes(trimmed)) {
      onChange(multiple ? [...safeSelected, trimmed] : [trimmed]);
    }
    setCustomInput('');
  };

  const summaryText =
    safeSelected.length === 0
      ? placeholder
      : safeSelected.length <= 2
      ? safeSelected.join(', ')
      : `${safeSelected[0]}, ${safeSelected[1]} (+${safeSelected.length - 2} more)`;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {label && (
        <div className="flex items-center gap-1.5 mb-1">
          <label className="block text-xs font-semibold text-slate-800">
            {label}
          </label>
          {(helpText || instruction) && (
            <HelpTooltip text={helpText || instruction || ''} label={label} />
          )}
        </div>
      )}
      {instruction && (
        <p className="text-xs text-slate-500 mb-1.5 leading-snug">{instruction}</p>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className={`w-full flex items-center justify-between gap-2 text-left bg-white border border-slate-200 rounded-md transition-colors hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/30 ${
          compact ? 'px-2.5 py-1.5 text-xs min-h-[34px]' : 'px-3 py-2 text-sm min-h-[40px]'
        }`}
      >
        <span
          className={`truncate ${
            safeSelected.length === 0 ? 'text-slate-400' : 'text-slate-900 font-medium'
          }`}
        >
          {summaryText}
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {safeSelected.length > 0 && multiple && (
            <span
              role="button"
              tabIndex={-1}
              title="Clear selection"
              onClick={(e) => {
                e.stopPropagation();
                onChange([]);
              }}
              className="p-0.5 text-slate-400 hover:text-slate-700 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>

      {open && (
        <div className="absolute z-40 mt-1 w-full min-w-[260px] bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
          <div className="p-2 border-b border-slate-100 flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter options..."
              className="w-full text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          <div className="max-h-56 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <div className="px-3 py-2.5 text-xs text-slate-500">No matching options</div>
            ) : (
              filtered.map((opt) => {
                const isSelected = safeSelected.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleValue(opt.value)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-slate-50 ${
                      isSelected ? 'bg-emerald-50/60 text-emerald-950 font-medium' : 'text-slate-700'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                          isSelected
                            ? 'bg-emerald-700 border-emerald-700 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                      </span>
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {typeof opt.count === 'number' && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                        {opt.count}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {allowCustom && (
            <div className="p-2 border-t border-slate-100 bg-slate-50 flex items-center gap-1.5">
              <input
                type="text"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustom();
                  }
                }}
                placeholder="Add custom entry..."
                className="flex-1 px-2 py-1 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-emerald-600"
              />
              <button
                type="button"
                onClick={handleAddCustom}
                className="px-2 py-1 text-xs font-medium bg-slate-900 text-white rounded hover:bg-slate-800 flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3 h-3" /> Add
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
