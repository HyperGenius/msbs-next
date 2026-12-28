import { NextResponse } from "next/server";

/** 撮影用の `@clerk/nextjs/server`。すべてのページを認証なしで開けるようにする。 */

export const createRouteMatcher = () => () => true;
export const clerkMiddleware = () => () => NextResponse.next();
