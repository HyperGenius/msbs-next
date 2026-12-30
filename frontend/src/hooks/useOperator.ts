/* frontend/src/hooks/useOperator.ts */
import { MINA_CRAWFORD } from "@/data/operators";
import { Operator } from "@/types/operator";

/**
 * 表示に使うオペレーターを決める。
 * 陣営などで切り替えるときは、ここだけを変える。パイロットの情報を取得できるよう、フックにしている。
 */
export function useOperator(): Operator {
  return MINA_CRAWFORD;
}
