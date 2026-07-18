import { Link } from "@tanstack/react-router";
import { Shield } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link to="/" className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-md bg-vault text-primary-foreground shadow-elegant">
            <Shield className="h-4 w-4" />
          </span>
          <span className="font-display text-lg font-semibold tracking-tight">
            NCPL <span className="text-gradient-gold">Pass</span>
          </span>
        </Link>
        <nav className="hidden items-center gap-8 text-sm md:flex">
          <a href="#features" className="text-muted-foreground hover:text-foreground">Features</a>
          <a href="#security" className="text-muted-foreground hover:text-foreground">Security</a>
          <a href="#sharing" className="text-muted-foreground hover:text-foreground">Sharing</a>
        </nav>
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm"><Link to="/login">Sign in</Link></Button>
          <Button asChild size="sm" className="shadow-elegant"><Link to="/login">Get started</Link></Button>
        </div>
      </div>
    </header>
  );
}
