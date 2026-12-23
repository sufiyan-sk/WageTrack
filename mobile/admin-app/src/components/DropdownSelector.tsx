import { Ionicons } from "@expo/vector-icons";
import {
    useCallback,
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
    type ComponentProps,
} from "react";
import {
    Dimensions,
    Keyboard,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";

import { borderRadius, iconSizes, shadows, typography, useTheme } from "@/theme";

import { EmployeeAvatar } from "./EmployeeAvatar";
import { usePortal } from "./PortalHost";

type IconName = ComponentProps<typeof Ionicons>["name"];

export interface DropdownOption<T extends string = string> {
    value: T;
    label: string;
    subtitle?: string | undefined;
    avatarName?: string | undefined;
    avatarUri?: string | undefined;
    icon?: IconName | undefined;
    searchText?: string | undefined;
}

export interface DropdownSelectorProps<T extends string = string> {
    options: DropdownOption<T>[];
    value: T;
    onSelect: (option: DropdownOption<T>) => void;
    label?: string | undefined;
    placeholder?: string | undefined;
    compactDisplayLabel?: string | undefined;
    searchable?: boolean | undefined;
    emptyTitle?: string | undefined;
    emptySubtitle?: string | undefined;
    loading?: boolean | undefined;
    disabled?: boolean | undefined;
    variant?: "field" | "compact" | undefined;
    icon?: IconName | undefined;
    showCardShadow?: boolean | undefined;
    menuAlign?: "left" | "right" | undefined;
    menuMinWidth?: number | undefined;
    error?: string | undefined;
    open?: boolean | undefined;
    onOpenChange?: ((open: boolean) => void) | undefined;
}

interface AnchorRect {
    left: number;
    top: number;
    width: number;
}

function HighlightedOptionLabel({
    text,
    query,
    isSelected,
}: {
    text: string;
    query: string;
    isSelected: boolean;
}) {
    const { colors } = useTheme();
    const trimmed = query.trim();
    if (!trimmed) {
        return (
            <Text
                numberOfLines={1}
                style={[
                    typography.bodyMedium,
                    {
                        color: isSelected ? colors.primaryDark : colors.textMain,
                        fontWeight: isSelected ? "700" : "600",
                    },
                ]}
            >
                {text}
            </Text>
        );
    }

    const lowerText = text.toLowerCase();
    const lowerQuery = trimmed.toLowerCase();
    const matchIndex = lowerText.indexOf(lowerQuery);

    if (matchIndex === -1) {
        return (
            <Text
                numberOfLines={1}
                style={[typography.bodyMedium, { color: colors.textMain, fontWeight: "600" }]}
            >
                {text}
            </Text>
        );
    }

    const before = text.slice(0, matchIndex);
    const match = text.slice(matchIndex, matchIndex + trimmed.length);
    const after = text.slice(matchIndex + trimmed.length);

    return (
        <Text
            numberOfLines={1}
            style={[typography.bodyMedium, { color: colors.textMain, fontWeight: "500" }]}
        >
            {before}
            <Text style={{ color: colors.primary, fontWeight: "800" }}>{match}</Text>
            {after}
        </Text>
    );
}

export function DropdownSelector<T extends string = string>({
    options,
    value,
    onSelect,
    label,
    placeholder = "Select an option...",
    compactDisplayLabel,
    searchable = false,
    emptyTitle = "No options available",
    emptySubtitle = "Try adjusting your selection",
    loading = false,
    disabled = false,
    variant = "field",
    icon = "chevron-expand-outline",
    showCardShadow = false,
    menuAlign = "left",
    menuMinWidth,
    error,
    open: openProp,
    onOpenChange,
}: DropdownSelectorProps<T>) {
    const { colors } = useTheme();
    const portalId = useId();
    const portalKey = `dropdown-selector-${portalId}`;
    const portal = usePortal();

    const triggerRef = useRef<View>(null);
    const inputRef = useRef<TextInput>(null);
    const suppressBlurRef = useRef(false);
    const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const [internalOpen, setInternalOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [anchor, setAnchor] = useState<AnchorRect | null>(null);
    const [keyboardHeight, setKeyboardHeight] = useState(0);

    const isOpen = openProp !== undefined ? openProp : internalOpen;

    const updateOpen = useCallback(
        (next: boolean) => {
            if (openProp === undefined) {
                setInternalOpen(next);
            }
            onOpenChange?.(next);
        },
        [openProp, onOpenChange],
    );

    const measureAnchor = useCallback(() => {
        if (!triggerRef.current) return;
        const measureTrigger = (hostOrigin: { x: number; y: number }) => {
            triggerRef.current?.measureInWindow((tx, ty, width, height) => {
                if (width <= 0 || height <= 0) return;
                setAnchor({
                    left: tx - hostOrigin.x,
                    top: ty - hostOrigin.y + height + 6,
                    width,
                });
            });
        };

        if (portal) {
            portal.measureHostInWindow(measureTrigger);
        } else {
            measureTrigger({ x: 0, y: 0 });
        }
    }, [portal]);

    const closeSelector = useCallback(() => {
        if (blurTimerRef.current) {
            clearTimeout(blurTimerRef.current);
            blurTimerRef.current = null;
        }
        suppressBlurRef.current = false;
        updateOpen(false);
        setQuery("");
        inputRef.current?.blur();
    }, [updateOpen]);

    useEffect(() => {
        if (!portal) return;
        return portal.subscribeDismiss(closeSelector);
    }, [portal, closeSelector]);

    useEffect(() => {
        if (isOpen) {
            measureAnchor();
            requestAnimationFrame(measureAnchor);
        }
    }, [isOpen, measureAnchor]);

    useEffect(() => {
        const showSub = Keyboard.addListener("keyboardDidShow", (event) => {
            setKeyboardHeight(event.endCoordinates?.height ?? 0);
            if (isOpen) {
                requestAnimationFrame(measureAnchor);
            }
        });
        const hideSub = Keyboard.addListener("keyboardDidHide", () => {
            setKeyboardHeight(0);
            if (isOpen) {
                requestAnimationFrame(measureAnchor);
            }
        });
        return () => {
            showSub.remove();
            hideSub.remove();
        };
    }, [isOpen, measureAnchor]);

    useEffect(() => {
        return () => {
            if (blurTimerRef.current) {
                clearTimeout(blurTimerRef.current);
            }
            portal?.removePortal(portalKey);
        };
    }, [portal, portalKey]);

    const selectedOption = useMemo(
        () => options.find((opt) => opt.value === value) ?? null,
        [options, value],
    );

    const filteredOptions = useMemo(() => {
        if (!searchable) return options;
        const needle = query.trim().toLowerCase();
        if (!needle) return options;
        return options.filter((opt) => {
            return (
                opt.label.toLowerCase().includes(needle) ||
                (opt.subtitle?.toLowerCase().includes(needle) ?? false) ||
                (opt.searchText?.toLowerCase().includes(needle) ?? false)
            );
        });
    }, [options, query, searchable]);

    const openSelector = () => {
        if (disabled) return;
        if (blurTimerRef.current) {
            clearTimeout(blurTimerRef.current);
            blurTimerRef.current = null;
        }
        if (!searchable) {
            Keyboard.dismiss();
        }
        updateOpen(true);
        setQuery("");
        measureAnchor();
        requestAnimationFrame(() => {
            measureAnchor();
            if (searchable) {
                inputRef.current?.focus();
            }
        });
        setTimeout(measureAnchor, 100);
    };

    const handleSelect = useCallback(
        (opt: DropdownOption<T>) => {
            suppressBlurRef.current = false;
            if (blurTimerRef.current) {
                clearTimeout(blurTimerRef.current);
                blurTimerRef.current = null;
            }
            onSelect(opt);
            updateOpen(false);
            setQuery("");
            inputRef.current?.blur();
            if (searchable) {
                Keyboard.dismiss();
            }
        },
        [onSelect, searchable, updateOpen],
    );

    const windowSize = Dimensions.get("window");
    const dropdownMaxHeight = anchor
        ? Math.min(244, Math.max(136, windowSize.height - keyboardHeight - anchor.top - 16))
        : 236;

    const dropdownPanel = useMemo(
        () => (
            <View
                style={[
                    shadows.hero,
                    {
                        backgroundColor: colors.surface,
                        borderRadius: borderRadius.lg,
                        borderWidth: 1.5,
                        borderColor: colors.primaryLight,
                        overflow: "hidden",
                    },
                ]}
            >
                <ScrollView
                    style={{ maxHeight: dropdownMaxHeight }}
                    nestedScrollEnabled
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator
                >
                    {filteredOptions.length === 0 ? (
                        <View className="items-center justify-center px-4 py-5">
                            <Text style={[typography.bodyMedium, { color: colors.textSecondary }]}>
                                {emptyTitle}
                            </Text>
                            <Text
                                className="mt-0.5"
                                style={[typography.caption, { color: colors.textMuted }]}
                            >
                                {emptySubtitle}
                            </Text>
                        </View>
                    ) : (
                        filteredOptions.map((opt, idx) => {
                            const isSelected = opt.value === value;
                            const isLast = idx === filteredOptions.length - 1;
                            const optionIcon = opt.icon ?? (!searchable ? icon : undefined);
                            return (
                                <TouchableOpacity
                                    key={opt.value || `option-${idx}`}
                                    onPressIn={() => {
                                        suppressBlurRef.current = true;
                                    }}
                                    onPress={() => handleSelect(opt)}
                                    activeOpacity={0.75}
                                    style={{
                                        flexDirection: "row",
                                        alignItems: "center",
                                        paddingHorizontal: 12,
                                        paddingVertical: 10,
                                        gap: 10,
                                        backgroundColor: isSelected
                                            ? colors.primaryLavender
                                            : colors.surface,
                                        borderBottomWidth: isLast ? 0 : 1,
                                        borderBottomColor: colors.borderSubtle,
                                    }}
                                >
                                    {opt.avatarName ? (
                                        <EmployeeAvatar
                                            name={opt.avatarName}
                                            {...(opt.avatarUri ? { imageUri: opt.avatarUri } : {})}
                                            size="sm"
                                        />
                                    ) : optionIcon ? (
                                        <View
                                            className="items-center justify-center"
                                            style={{
                                                width: 32,
                                                height: 32,
                                                borderRadius: borderRadius.pill,
                                                backgroundColor: isSelected
                                                    ? colors.surface
                                                    : colors.primarySoft,
                                            }}
                                        >
                                            <Ionicons
                                                name={optionIcon}
                                                size={iconSizes.sm}
                                                color={colors.primary}
                                            />
                                        </View>
                                    ) : null}

                                    <View className="flex-1" style={{ minWidth: 0 }}>
                                        <HighlightedOptionLabel
                                            text={opt.label}
                                            query={searchable ? query : ""}
                                            isSelected={isSelected}
                                        />
                                        {opt.subtitle ? (
                                            <Text
                                                numberOfLines={1}
                                                style={[
                                                    typography.caption,
                                                    { color: colors.textSecondary, marginTop: 1 },
                                                ]}
                                            >
                                                {opt.subtitle}
                                            </Text>
                                        ) : null}
                                    </View>

                                    {isSelected ? (
                                        <Ionicons
                                            name="checkmark-circle"
                                            size={iconSizes.md}
                                            color={colors.primary}
                                        />
                                    ) : null}
                                </TouchableOpacity>
                            );
                        })
                    )}
                </ScrollView>
            </View>
        ),
        [
            colors,
            dropdownMaxHeight,
            emptySubtitle,
            emptyTitle,
            filteredOptions,
            handleSelect,
            icon,
            query,
            searchable,
            value,
        ],
    );

    const menuLayout = useMemo(() => {
        if (!anchor) return null;
        const maxAllowed = Math.max(160, windowSize.width - 24);
        const menuWidth = Math.min(
            maxAllowed,
            Math.max(anchor.width, menuMinWidth ?? anchor.width),
        );
        const left =
            menuAlign === "right"
                ? Math.max(12, anchor.left + anchor.width - menuWidth)
                : Math.min(anchor.left, windowSize.width - menuWidth - 12);

        return { top: anchor.top, left, width: menuWidth };
    }, [anchor, menuAlign, menuMinWidth, windowSize.width]);

    useEffect(() => {
        if (!portal) return;
        if (!isOpen || !menuLayout) {
            portal.removePortal(portalKey);
            return;
        }

        portal.setPortal(
            portalKey,
            <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
                {!searchable ? (
                    <Pressable style={StyleSheet.absoluteFill} onPress={closeSelector} />
                ) : null}
                <View
                    style={{
                        position: "absolute",
                        top: menuLayout.top,
                        left: menuLayout.left,
                        width: menuLayout.width,
                        zIndex: 9999,
                        elevation: 24,
                    }}
                >
                    {dropdownPanel}
                </View>
            </View>,
        );
    }, [portal, portalKey, isOpen, menuLayout, searchable, closeSelector, dropdownPanel]);

    const closedDisplayText = selectedOption
        ? selectedOption.subtitle && searchable
            ? `${selectedOption.label} (${selectedOption.subtitle.split(" · ")[0] ?? ""})`
            : selectedOption.label
        : "";

    if (variant === "compact") {
        const displayLabel =
            compactDisplayLabel ?? (selectedOption ? selectedOption.label : placeholder);
        return (
            <View ref={triggerRef} onLayout={() => isOpen && measureAnchor()}>
                <TouchableOpacity
                    disabled={disabled}
                    onPress={() => {
                        if (isOpen) {
                            closeSelector();
                        } else {
                            openSelector();
                        }
                    }}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={label ?? placeholder}
                    className="flex-row items-center gap-1.5 px-3"
                    style={[
                        shadows.card,
                        {
                            height: 48,
                            borderRadius: borderRadius.md,
                            backgroundColor: isOpen ? colors.primaryLavender : colors.primarySoft,
                            borderWidth: 1,
                            borderColor: isOpen ? colors.primary : colors.primaryBorderSoft,
                            maxWidth: 136,
                        },
                    ]}
                >
                    <Ionicons name={icon} size={iconSizes.sm} color={colors.primary} />
                    <Text
                        style={[
                            typography.caption,
                            { color: colors.primaryDark, fontWeight: "700" },
                        ]}
                        numberOfLines={1}
                    >
                        {displayLabel}
                    </Text>
                    <Ionicons
                        name={isOpen ? "chevron-up" : "chevron-down"}
                        size={iconSizes.xs}
                        color={colors.primary}
                    />
                </TouchableOpacity>
            </View>
        );
    }

    const activePlaceholder = isOpen
        ? selectedOption
            ? closedDisplayText || selectedOption.label
            : placeholder
        : placeholder;

    const triggerBorderColor = error
        ? colors.danger
        : isOpen
          ? colors.primary
          : colors.borderDefault;

    return (
        <View
            className="gap-1.5"
            style={{
                width: "100%",
                minWidth: 0,
                position: "relative",
                zIndex: isOpen ? 50 : 1,
            }}
        >
            {label ? (
                <Text style={[typography.caption, { color: colors.textMain, fontWeight: "600" }]}>
                    {label}
                </Text>
            ) : null}

            {searchable ? (
                <View
                    ref={triggerRef}
                    onLayout={() => {
                        if (isOpen) measureAnchor();
                    }}
                    className="flex-row items-center px-3"
                    style={[
                        showCardShadow ? shadows.card : undefined,
                        {
                            width: "100%",
                            minWidth: 0,
                            minHeight: 52,
                            borderRadius: borderRadius.md,
                            backgroundColor: disabled
                                ? colors.surfaceMuted
                                : isOpen
                                  ? colors.surfaceTint
                                  : colors.surface,
                            borderWidth: 1.5,
                            borderColor: triggerBorderColor,
                            gap: 10,
                        },
                    ]}
                >
                    {!isOpen && selectedOption?.avatarName ? (
                        <EmployeeAvatar
                            name={selectedOption.avatarName}
                            {...(selectedOption.avatarUri
                                ? { imageUri: selectedOption.avatarUri }
                                : {})}
                            size="sm"
                        />
                    ) : (
                        <View
                            className="items-center justify-center"
                            style={{
                                width: 34,
                                height: 34,
                                borderRadius: borderRadius.pill,
                                backgroundColor: colors.primarySoft,
                            }}
                        >
                            <Ionicons
                                name="search-outline"
                                size={iconSizes.sm}
                                color={colors.primary}
                            />
                        </View>
                    )}

                    <TextInput
                        ref={inputRef}
                        editable={!disabled}
                        value={isOpen ? query : closedDisplayText}
                        onFocus={() => {
                            if (!isOpen) {
                                updateOpen(true);
                                setQuery("");
                            }
                            measureAnchor();
                            requestAnimationFrame(measureAnchor);
                            setTimeout(measureAnchor, 100);
                        }}
                        onBlur={() => {
                            if (blurTimerRef.current) {
                                clearTimeout(blurTimerRef.current);
                            }
                            blurTimerRef.current = setTimeout(() => {
                                if (suppressBlurRef.current) {
                                    suppressBlurRef.current = false;
                                    return;
                                }
                                updateOpen(false);
                                setQuery("");
                            }, 160);
                        }}
                        onChangeText={(text) => {
                            if (!isOpen) {
                                updateOpen(true);
                                measureAnchor();
                            }
                            setQuery(text);
                        }}
                        placeholder={loading ? "Loading..." : activePlaceholder}
                        placeholderTextColor={
                            isOpen && selectedOption ? colors.textSecondary : colors.textMuted
                        }
                        autoCapitalize="words"
                        autoCorrect={false}
                        returnKeyType="search"
                        accessibilityLabel={label ?? placeholder}
                        style={[
                            typography.body,
                            {
                                flex: 1,
                                minWidth: 0,
                                paddingVertical: 10,
                                color: colors.textMain,
                                fontWeight: !isOpen && selectedOption ? "600" : "400",
                            },
                        ]}
                    />

                    {isOpen && query.length > 0 ? (
                        <TouchableOpacity
                            onPressIn={() => {
                                suppressBlurRef.current = true;
                            }}
                            onPress={() => {
                                suppressBlurRef.current = false;
                                setQuery("");
                                inputRef.current?.focus();
                            }}
                            hitSlop={8}
                            accessibilityLabel="Clear search"
                        >
                            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
                        </TouchableOpacity>
                    ) : null}

                    <TouchableOpacity
                        disabled={disabled}
                        onPressIn={() => {
                            suppressBlurRef.current = true;
                        }}
                        onPress={() => {
                            suppressBlurRef.current = false;
                            if (isOpen) {
                                closeSelector();
                            } else {
                                openSelector();
                            }
                        }}
                        hitSlop={8}
                        accessibilityLabel={isOpen ? "Collapse options" : "Expand options"}
                        style={{
                            width: 28,
                            height: 28,
                            borderRadius: borderRadius.pill,
                            backgroundColor: isOpen ? colors.primarySoft : "transparent",
                            alignItems: "center",
                            justifyContent: "center",
                        }}
                    >
                        <Ionicons
                            name={isOpen ? "chevron-up" : "chevron-down"}
                            size={iconSizes.sm}
                            color={isOpen ? colors.primary : colors.textSecondary}
                        />
                    </TouchableOpacity>
                </View>
            ) : (
                <TouchableOpacity
                    ref={triggerRef}
                    disabled={disabled}
                    onLayout={() => {
                        if (isOpen) measureAnchor();
                    }}
                    onPress={() => {
                        if (isOpen) {
                            closeSelector();
                        } else {
                            openSelector();
                        }
                    }}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={label ?? placeholder}
                    className="flex-row items-center px-3"
                    style={[
                        showCardShadow ? shadows.card : undefined,
                        {
                            width: "100%",
                            minWidth: 0,
                            minHeight: 52,
                            borderRadius: borderRadius.md,
                            backgroundColor: disabled
                                ? colors.surfaceMuted
                                : isOpen
                                  ? colors.surfaceTint
                                  : colors.surface,
                            borderWidth: 1.5,
                            borderColor: triggerBorderColor,
                            gap: 10,
                        },
                    ]}
                >
                    {selectedOption?.avatarName ? (
                        <EmployeeAvatar
                            name={selectedOption.avatarName}
                            {...(selectedOption.avatarUri
                                ? { imageUri: selectedOption.avatarUri }
                                : {})}
                            size="sm"
                        />
                    ) : (
                        <View
                            className="items-center justify-center"
                            style={{
                                width: 34,
                                height: 34,
                                borderRadius: borderRadius.pill,
                                backgroundColor: colors.primarySoft,
                            }}
                        >
                            <Ionicons
                                name={selectedOption?.icon ?? icon}
                                size={iconSizes.sm}
                                color={colors.primary}
                            />
                        </View>
                    )}

                    <Text
                        numberOfLines={1}
                        style={[
                            typography.body,
                            {
                                flex: 1,
                                minWidth: 0,
                                color: selectedOption ? colors.textMain : colors.textMuted,
                                fontWeight: selectedOption ? "600" : "400",
                            },
                        ]}
                    >
                        {loading
                            ? "Loading..."
                            : selectedOption
                              ? selectedOption.label
                              : placeholder}
                    </Text>

                    <View
                        style={{
                            width: 28,
                            height: 28,
                            borderRadius: borderRadius.pill,
                            backgroundColor: isOpen ? colors.primarySoft : "transparent",
                            alignItems: "center",
                            justifyContent: "center",
                        }}
                    >
                        <Ionicons
                            name={isOpen ? "chevron-up" : "chevron-down"}
                            size={iconSizes.sm}
                            color={isOpen ? colors.primary : colors.textSecondary}
                        />
                    </View>
                </TouchableOpacity>
            )}

            {error ? (
                <Text style={[typography.caption, { color: colors.danger }]}>{error}</Text>
            ) : null}

            {!portal && isOpen ? (
                <View
                    style={{
                        position: "absolute",
                        top: "100%",
                        left: 0,
                        right: 0,
                        marginTop: 6,
                        zIndex: 9999,
                        elevation: 24,
                    }}
                >
                    {dropdownPanel}
                </View>
            ) : null}
        </View>
    );
}
