import { useState } from "react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/shadcn/alert-dialog";
import { Avatar, AvatarFallback } from "@/shared/ui/shadcn/avatar";
import { Badge } from "@/shared/ui/shadcn/badge";
import { Button } from "@/shared/ui/shadcn/button";
import { ButtonGroup } from "@/shared/ui/shadcn/button-group";
import { Calendar } from "@/shared/ui/shadcn/calendar";
import { Checkbox } from "@/shared/ui/shadcn/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/ui/shadcn/collapsible";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/shared/ui/shadcn/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/shadcn/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/shadcn/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/shared/ui/shadcn/empty";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/ui/shadcn/field";
import { Input } from "@/shared/ui/shadcn/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/shared/ui/shadcn/input-group";
import { Item, ItemContent, ItemDescription, ItemTitle } from "@/shared/ui/shadcn/item";
import { Kbd } from "@/shared/ui/shadcn/kbd";
import { Label } from "@/shared/ui/shadcn/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/shadcn/popover";
import { Progress } from "@/shared/ui/shadcn/progress";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/shadcn/radio-group";
import { ScrollArea } from "@/shared/ui/shadcn/scroll-area";
import { Separator } from "@/shared/ui/shadcn/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/shared/ui/shadcn/sheet";
import { Sidebar, SidebarProvider } from "@/shared/ui/shadcn/sidebar";
import { Skeleton } from "@/shared/ui/shadcn/skeleton";
import { Spinner } from "@/shared/ui/shadcn/spinner";
import { Switch } from "@/shared/ui/shadcn/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/shadcn/tabs";
import { Textarea } from "@/shared/ui/shadcn/textarea";
import { Toggle } from "@/shared/ui/shadcn/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/shadcn/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/ui/shadcn/tooltip";
import { DingToaster, toast } from "@/shared/ui/ding/ding-toaster";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/reui/alert";
import { Filters, createFilterQuery, createFilterRule } from "@/shared/ui/reui";
import type { FilterField, FilterQuery } from "@/shared/ui/reui";
import * as reui from "@/shared/ui/reui";
import * as shadcn from "@/shared/ui/shadcn";
import "../../../src/app/styles/styles.css";
import { axeViolations } from "../../axe";
import { clearToasts, expectToast } from "../../toast";

const TOAST_TITLE = "Saved";
const SCHEMES = ["light", "dark"] as const;
const DARK_CLASS = "dark";
const BUTTON_VARIANTS = [
  "default",
  "outline",
  "secondary",
  "ghost",
  "destructive",
  "link",
] as const;
const BADGE_VARIANTS = ["default", "secondary", "destructive", "outline", "ghost", "link"] as const;
const REUI_ALERT_VARIANTS = [
  "default",
  "destructive",
  "info",
  "success",
  "warning",
  "invert",
] as const;

const FILTER_FIELDS: FilterField[] = [
  {
    id: "status",
    label: "Status",
    type: "select",
    options: [
      { value: "paid", label: "Paid" },
      { value: "pending", label: "Pending" },
    ],
  },
];

function OrderFilters(): ReactElement {
  const [query, setQuery] = useState<FilterQuery>(() =>
    createFilterQuery([
      createFilterRule({ id: "seed", path: ["status"], operator: "is_any_of", value: ["paid"] }),
    ]),
  );
  return <Filters fields={FILTER_FIELDS} query={query} onQueryChange={setQuery} showClear />;
}

const SCENES = {
  actions: () => (
    <div>
      <ButtonGroup>
        <Button variant="outline">Previous</Button>
        <Button variant="outline">Next</Button>
      </ButtonGroup>
      <Toggle aria-label="Bold">B</Toggle>
      <ToggleGroup aria-label="Density">
        <ToggleGroupItem value="comfortable">Comfortable</ToggleGroupItem>
        <ToggleGroupItem value="compact">Compact</ToggleGroupItem>
      </ToggleGroup>
      <Kbd>K</Kbd>
      <Spinner aria-label="Loading orders" />
      <Button disabled>Save</Button>
      <Input disabled aria-label="Locked name" />
      <Label>
        <Checkbox disabled /> Archived
      </Label>
    </div>
  ),
  variants: () => (
    <div>
      {BUTTON_VARIANTS.map((variant) => (
        <Button key={variant} variant={variant}>
          {variant}
        </Button>
      ))}
      {BADGE_VARIANTS.map((variant) => (
        <Badge key={variant} variant={variant}>
          {variant}
        </Badge>
      ))}
      {REUI_ALERT_VARIANTS.map((variant) => (
        <Alert key={variant} variant={variant}>
          <AlertTitle>{variant}</AlertTitle>
          <AlertDescription>{variant}</AlertDescription>
        </Alert>
      ))}
    </div>
  ),
  inputs: () => (
    <form className="flex flex-col gap-4">
      <Field>
        <FieldLabel htmlFor="name">Name</FieldLabel>
        <Input id="name" aria-describedby="name-help" />
        <FieldDescription id="name-help">Shown to customers</FieldDescription>
        <FieldError>Required</FieldError>
      </Field>
      <InputGroup>
        <InputGroupAddon>EUR</InputGroupAddon>
        <InputGroupInput aria-label="Price" />
      </InputGroup>
      <Label htmlFor="notes">Notes</Label>
      <Textarea id="notes" />
      <Label>
        <Checkbox /> Featured
      </Label>
      <Label>
        <Switch /> Visible
      </Label>
      <RadioGroup aria-label="Status" defaultValue="draft">
        <Label>
          <RadioGroupItem value="draft" /> Draft
        </Label>
        <Label>
          <RadioGroupItem value="live" /> Live
        </Label>
      </RadioGroup>
    </form>
  ),
  display: () => (
    <div>
      <Item>
        <ItemContent>
          <ItemTitle>Customer</ItemTitle>
          <ItemDescription>Ada Lovelace</ItemDescription>
        </ItemContent>
      </Item>
      <Separator />
      <Skeleton className="h-4 w-24" />
      <Progress value={40} aria-label="Import progress" />
      <Avatar>
        <AvatarFallback>AL</AvatarFallback>
      </Avatar>
      <Alert variant="warning">
        <AlertTitle>Stock low</AlertTitle>
        <AlertDescription>Three items left</AlertDescription>
      </Alert>
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No orders</EmptyTitle>
          <EmptyDescription>Orders appear here</EmptyDescription>
        </EmptyHeader>
      </Empty>
      <Tabs defaultValue="details">
        <TabsList>
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
        <TabsContent value="details">Details panel</TabsContent>
      </Tabs>
      <Collapsible>
        <CollapsibleTrigger render={<Button variant="outline" />}>More</CollapsibleTrigger>
        <CollapsibleContent>Hidden details</CollapsibleContent>
      </Collapsible>
      <ScrollArea className="h-20">Scrollable content</ScrollArea>
      <Calendar mode="single" />
    </div>
  ),
  dialog: () => (
    <Dialog open>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit order</DialogTitle>
          <DialogDescription>Change the order details</DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  ),
  alertDialog: () => (
    <AlertDialog open>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete order?</AlertDialogTitle>
          <AlertDialogDescription>This cannot be undone</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction>Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  ),
  sheet: () => (
    <Sheet open>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Order 42</SheetTitle>
          <SheetDescription>Peek at the order</SheetDescription>
        </SheetHeader>
      </SheetContent>
    </Sheet>
  ),
  popover: () => (
    <Popover open>
      <PopoverTrigger render={<Button variant="outline" />}>Filters</PopoverTrigger>
      <PopoverContent aria-label="Filters">Filter body</PopoverContent>
    </Popover>
  ),
  menu: () => (
    <DropdownMenu open>
      <DropdownMenuTrigger render={<Button variant="outline" />}>Actions</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem>Archive</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  tooltip: () => (
    <TooltipProvider>
      <Tooltip open>
        <TooltipTrigger render={<Button variant="outline" />}>Info</TooltipTrigger>
        <TooltipContent>More information</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ),
  command: () => (
    <Command label="Search">
      <CommandInput aria-label="Search" />
      <CommandList>
        <CommandEmpty>No results</CommandEmpty>
        <CommandGroup heading="Resources">
          <CommandItem>Orders</CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>
  ),
  sidebar: () => (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <nav aria-label="Catalog">
          <a href="#products">Products</a>
        </nav>
      </Sidebar>
    </SidebarProvider>
  ),
  filters: () => <OrderFilters />,
} as const satisfies Readonly<Record<string, () => ReactElement>>;

type Screen = Awaited<ReturnType<typeof render>>;

async function placed(popup: Element | null): Promise<void> {
  await expect.poll(() => popup?.hasAttribute("data-side")).toBe(true);
  await expect.poll(() => popup?.hasAttribute("data-starting-style")).toBe(false);
}

const READY: Partial<Record<keyof typeof SCENES, (screen: Screen) => Promise<void>>> = {
  popover: async (screen) => {
    const popup = screen.getByRole("dialog", { name: "Filters" });
    await expect.element(popup).toBeVisible();
    await placed(popup.element().closest("[data-side]") ?? popup.element());
  },
  menu: async (screen) => {
    const menu = screen.getByRole("menu");
    await expect.element(menu).toHaveFocus();
    await placed(menu.element());
  },
  tooltip: async (screen) => {
    const tip = screen.getByText("More information");
    await expect.element(tip).toBeVisible();
    await placed(tip.element().closest("[data-side]"));
  },
};

async function mount(scene: keyof typeof SCENES): Promise<void> {
  const Scene = SCENES[scene];
  const screen = await render(
    <main>
      <Scene />
    </main>,
  );
  await READY[scene]?.(screen);
}

function sceneNames(): (keyof typeof SCENES)[] {
  return Object.keys(SCENES).filter((name): name is keyof typeof SCENES => name in SCENES);
}

afterEach(async () => {
  document.documentElement.classList.remove(DARK_CLASS);
  await clearToasts();
});

describe("vendored kits", () => {
  it.each(SCHEMES.flatMap((scheme) => sceneNames().map((scene) => ({ scheme, scene }))))(
    "should_render_without_axe_violations_when_mounting_each_kit_primitive ($scene, $scheme)",
    async ({ scheme, scene }) => {
      const root = document.documentElement.classList;
      root.toggle(DARK_CLASS, scheme === "dark");

      await mount(scene);

      expect(await axeViolations()).toEqual([]);
    },
  );

  it("should_show_ding_toast_with_token_colors_when_toast_success_is_called", async () => {
    await render(<DingToaster />);

    toast.success(TOAST_TITLE);

    await expectToast(TOAST_TITLE);
    const viewport = document.querySelector(".tst-viewport");
    const root = getComputedStyle(document.documentElement);
    const toastStyle = viewport === null ? undefined : getComputedStyle(viewport);
    expect(toastStyle?.getPropertyValue("--tst-bg").trim()).toBe(
      root.getPropertyValue("--popover").trim(),
    );
    expect(toastStyle?.getPropertyValue("--tst-success").trim()).toBe(
      root.getPropertyValue("--success").trim(),
    );
  });

  it("should_draw_one_ring_when_an_invalid_field_has_focus", async () => {
    const screen = await render(
      <InputGroup>
        <InputGroupInput aria-label="Email" aria-invalid />
      </InputGroup>,
    );
    const input = screen.getByRole("textbox", { name: "Email" });
    await userEvent.click(input);
    await userEvent.keyboard("a");

    const group = input.element().closest('[data-slot="input-group"]');
    const style = getComputedStyle(group ?? document.body);
    expect(style.outlineStyle).toBe("solid");
    expect(style.boxShadow).not.toMatch(/[1-9]\d*px/);
  });

  it("should_offer_one_alert_when_both_kits_are_loaded", () => {
    const kits: readonly Readonly<Record<string, unknown>>[] = [shadcn, reui];

    expect(kits.filter((kit) => "Alert" in kit)).toEqual([reui]);
  });
});
