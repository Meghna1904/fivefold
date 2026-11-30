export type Envelope = { id:string;name:string;pct:number;rollover:string;categories:string[] };
export type Account = { id:string;name:string;type:string;opening:number };
export type Entry = {id:string;type:string;account:string;to?:string;amount:number;date:string;description:string;category:string;envelope:string|null;notes?:string;need?:string;billKey?:string;billPreviousEnvelope?:string|null;billCreated?:boolean};
export type Bill = {id:string;name:string;amount:number;start:string;end:string|null;unit:string;interval:number;category:string;envelope:string;account:string;paused:boolean};
export type Occurrence = Bill & {date:string;key:string;payment?:Entry};
export type Cycle = {id:string;start:string;amount:number;envelopes:Envelope[];allocations:Record<string,number>;carry:Record<string,number>;savedAtStart:number};
export type Bucket = 'live'|'grow'|'protect'|'learn'|'enjoy';
export type FlexibleGroup = 'transport'|'toiletries'|'misc'|'groceries';
export type LivePlan = {mode:'shared'|'separate';limits:Record<FlexibleGroup,number>};
export type BucketItem = {id:string;name:string;target:number;saved:number;done:boolean};
export type BucketSettings = {
  live?:LivePlan;
  grow?:{account?:string|null;items?:BucketItem[]};
  protect?:{account?:string|null;target?:number};
  learn?:{items?:BucketItem[]};
  enjoy?:{items?:BucketItem[]};
};
export type State = {
  profile:{name:string;day:number;salary:number;essential:number}|null;
  envelopes:Envelope[];accounts:Account[];entries:Entry[];cycles:Cycle[];bills:Bill[];
  moves:{id:string;cycle:string;from:string;to:string;amount:number;date:string}[];theme:string;buckets?:BucketSettings;
};
export type Total = Envelope & {used:number;planned:number;remaining:number;carried:number;moved:number};
export type Commit = (action:Record<string,unknown>)=>Promise<void>;
