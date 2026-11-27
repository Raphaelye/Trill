import { clerkMiddleware } from "@clerk/nextjs/server";
import { ROUTES } from "@/lib/routes";

// Clerk reads the session on every request. Routes are public by default: each (app) page
// calls `await auth.protect()`, which sends signed-out visitors to the custom /login page.
export default clerkMiddleware({ signInUrl: ROUTES.login, signUpUrl: ROUTES.signup });

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
