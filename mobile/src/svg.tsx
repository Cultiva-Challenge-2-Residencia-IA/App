import { Platform } from "react-native"
import SvgBase, { type SvgProps } from "react-native-svg"

export * from "react-native-svg"

/**
 * `Svg` do react-native-svg. Na web, ele repassa ao `<svg>` as props nativas de acessibilidade (`accessible`,
 * `accessibilityElementsHidden`, `importantForAccessibility`), que o React rejeita com avisos no console. Aqui elas
 * viram `aria-hidden`, e no Android e no iOS nada muda.
 */
export default function Svg(props: SvgProps) {
  if (Platform.OS !== "web") return <SvgBase {...props} />
  const { accessible, accessibilityElementsHidden, importantForAccessibility, ...resto } = props
  const escondido = accessible === false || accessibilityElementsHidden === true || importantForAccessibility === "no-hide-descendants"
  return <SvgBase {...resto} {...(escondido ? { "aria-hidden": true } : {})} />
}
