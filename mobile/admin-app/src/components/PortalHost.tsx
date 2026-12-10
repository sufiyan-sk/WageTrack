import {
    createContext,
    useCallback,
    useContext,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from "react";
import { StyleSheet, View } from "react-native";

interface PortalContextValue {
    setPortal: (key: string, node: ReactNode) => void;
    removePortal: (key: string) => void;
    measureHostInWindow: (callback: (origin: { x: number; y: number }) => void) => void;
    dismissAll: () => void;
    subscribeDismiss: (listener: () => void) => () => void;
}

const PortalContext = createContext<PortalContextValue | null>(null);

export function PortalProvider({ children }: { children: ReactNode }) {
    const hostRef = useRef<View>(null);
    const dismissListenersRef = useRef<Set<() => void>>(new Set());
    const [portals, setPortals] = useState<Record<string, ReactNode>>({});

    const setPortal = useCallback((key: string, node: ReactNode) => {
        setPortals((prev) => ({ ...prev, [key]: node }));
    }, []);

    const removePortal = useCallback((key: string) => {
        setPortals((prev) => {
            if (!(key in prev)) return prev;
            const next = { ...prev };
            delete next[key];
            return next;
        });
    }, []);

    const measureHostInWindow = useCallback(
        (callback: (origin: { x: number; y: number }) => void) => {
            if (!hostRef.current) {
                callback({ x: 0, y: 0 });
                return;
            }
            hostRef.current.measureInWindow((x, y) => {
                callback({ x, y });
            });
        },
        [],
    );

    const dismissAll = useCallback(() => {
        dismissListenersRef.current.forEach((listener) => {
            listener();
        });
    }, []);

    const subscribeDismiss = useCallback((listener: () => void) => {
        dismissListenersRef.current.add(listener);
        return () => {
            dismissListenersRef.current.delete(listener);
        };
    }, []);

    const contextValue = useMemo<PortalContextValue>(
        () => ({
            setPortal,
            removePortal,
            measureHostInWindow,
            dismissAll,
            subscribeDismiss,
        }),
        [setPortal, removePortal, measureHostInWindow, dismissAll, subscribeDismiss],
    );

    const entries = Object.entries(portals);

    return (
        <PortalContext.Provider value={contextValue}>
            <View style={{ flex: 1 }}>
                {children}
                <View
                    ref={hostRef}
                    pointerEvents="box-none"
                    style={[StyleSheet.absoluteFill, { zIndex: 9999, elevation: 24 }]}
                >
                    {entries.map(([key, node]) => (
                        <View key={key} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
                            {node}
                        </View>
                    ))}
                </View>
            </View>
        </PortalContext.Provider>
    );
}

export function usePortal(): PortalContextValue | null {
    return useContext(PortalContext);
}
