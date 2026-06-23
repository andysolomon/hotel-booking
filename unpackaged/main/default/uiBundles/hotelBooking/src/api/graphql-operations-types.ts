export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
export type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
export type MakeOptional<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]?: Maybe<T[SubKey]> };
export type MakeMaybe<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]: Maybe<T[SubKey]> };
export type MakeEmpty<T extends { [key: string]: unknown }, K extends keyof T> = { [_ in K]?: never };
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string; }
  String: { input: string; output: string; }
  Boolean: { input: boolean; output: boolean; }
  Int: { input: number; output: number; }
  Float: { input: number; output: number; }
  Base64: { input: string; output: string; }
  Currency: { input: number | string; output: number; }
  Date: { input: string; output: string; }
  DateTime: { input: string; output: string; }
  Double: { input: number | string; output: number; }
  Email: { input: string; output: string; }
  EncryptedString: { input: string; output: string; }
  /** Can be set to an ID or a Reference to the result of another mutation operation. */
  IdOrRef: { input: string; output: string; }
  JSON: { input: string; output: string; }
  Latitude: { input: number | string; output: number; }
  /** A 64-bit signed integer */
  Long: { input: number; output: number; }
  LongTextArea: { input: string; output: string; }
  Longitude: { input: number | string; output: number; }
  MultiPicklist: { input: string; output: string; }
  Percent: { input: number | string; output: number; }
  PhoneNumber: { input: string; output: string; }
  Picklist: { input: string; output: string; }
  RichTextArea: { input: string; output: string; }
  TextArea: { input: string; output: string; }
  Time: { input: string; output: string; }
  Url: { input: string; output: string; }
};

export enum DataType {
  Address = 'ADDRESS',
  Anytype = 'ANYTYPE',
  Base64 = 'BASE64',
  Boolean = 'BOOLEAN',
  Combobox = 'COMBOBOX',
  Complexvalue = 'COMPLEXVALUE',
  Currency = 'CURRENCY',
  Date = 'DATE',
  Datetime = 'DATETIME',
  Double = 'DOUBLE',
  Email = 'EMAIL',
  Encryptedstring = 'ENCRYPTEDSTRING',
  Int = 'INT',
  Json = 'JSON',
  Junctionidlist = 'JUNCTIONIDLIST',
  Location = 'LOCATION',
  Long = 'LONG',
  Multipicklist = 'MULTIPICKLIST',
  Percent = 'PERCENT',
  Phone = 'PHONE',
  Picklist = 'PICKLIST',
  Reference = 'REFERENCE',
  String = 'STRING',
  Textarea = 'TEXTAREA',
  Time = 'TIME',
  Url = 'URL'
}

export enum FieldExtraTypeInfo {
  ExternalLookup = 'EXTERNAL_LOOKUP',
  ImageUrl = 'IMAGE_URL',
  IndirectLookup = 'INDIRECT_LOOKUP',
  Personname = 'PERSONNAME',
  Plaintextarea = 'PLAINTEXTAREA',
  Richtextarea = 'RICHTEXTAREA',
  SwitchablePersonname = 'SWITCHABLE_PERSONNAME'
}

export enum LayoutComponentType {
  Canvas = 'CANVAS',
  CustomLink = 'CUSTOM_LINK',
  EmptySpace = 'EMPTY_SPACE',
  Field = 'FIELD',
  ReportChart = 'REPORT_CHART',
  VisualforcePage = 'VISUALFORCE_PAGE'
}

export enum LayoutMode {
  Create = 'CREATE',
  Edit = 'EDIT',
  View = 'VIEW'
}

export enum LayoutType {
  Compact = 'COMPACT',
  Full = 'FULL'
}

export type Reservation__CCreateInput = {
  Reservation__c: Reservation__CCreateRepresentation;
};

export type Reservation__CCreateRepresentation = {
  Check_In__c?: InputMaybe<Scalars['Date']['input']>;
  Check_Out__c?: InputMaybe<Scalars['Date']['input']>;
  Guest__c?: InputMaybe<Scalars['IdOrRef']['input']>;
  OwnerId?: InputMaybe<Scalars['IdOrRef']['input']>;
  Room__c?: InputMaybe<Scalars['IdOrRef']['input']>;
  Status__c?: InputMaybe<Scalars['Picklist']['input']>;
  Total_Price__c?: InputMaybe<Scalars['Currency']['input']>;
};

export enum ResultOrder {
  Asc = 'ASC',
  Desc = 'DESC'
}

export enum TabOrder {
  LeftRight = 'LEFT_RIGHT',
  TopDown = 'TOP_DOWN'
}

export enum UiBehavior {
  Edit = 'EDIT',
  Readonly = 'READONLY',
  Required = 'REQUIRED'
}

export type RoomsForBookingQueryVariables = Exact<{ [key: string]: never; }>;


export type RoomsForBookingQuery = { uiapi: { query: { Room__c?: { edges?: Array<{ node?: { Id: string, Name?: { value?: string | null } | null, Price_Per_Night__c?: { value?: number | null } | null, Property__r?: { Name?: { value?: string | null } | null, City__c?: { value?: string | null } | null } | null } | null } | null> | null } | null } } };

export type RecentReservationsQueryVariables = Exact<{ [key: string]: never; }>;


export type RecentReservationsQuery = { uiapi: { query: { Reservation__c?: { edges?: Array<{ node?: { Id: string, Name?: { value?: string | null } | null, Status__c?: { value?: string | null } | null, Check_In__c?: { value?: string | null } | null, Check_Out__c?: { value?: string | null } | null, Total_Price__c?: { value?: number | null } | null, Room__r?: { Name?: { value?: string | null } | null } | null } | null } | null> | null } | null } } };

export type CreateReservationMutationVariables = Exact<{
  input: Reservation__CCreateInput;
}>;


export type CreateReservationMutation = { uiapi: { Reservation__cCreate?: { Record?: { Id: string, Name?: { value?: string | null } | null } | null } | null } };

export type PropertiesWithRoomsQueryVariables = Exact<{ [key: string]: never; }>;


export type PropertiesWithRoomsQuery = { uiapi: { query: { Property__c?: { edges?: Array<{ node?: { Id: string, Name?: { value?: string | null } | null, City__c?: { value?: string | null } | null, Rooms__r?: { edges?: Array<{ node?: { Id: string, Name?: { value?: string | null } | null, Price_Per_Night__c?: { value?: number | null } | null } | null } | null> | null } | null } | null } | null> | null } | null } } };

export type SearchListingsQueryVariables = Exact<{ [key: string]: never; }>;


export type SearchListingsQuery = { uiapi: { query: { Listing__c?: { edges?: Array<{ node?: { Id: string, Name?: { value?: string | null } | null, Property_Name__c?: { value?: string | null } | null, City__c?: { value?: string | null } | null, Price_Per_Night__c?: { value?: number | null } | null, BookedRanges__r?: { edges?: Array<{ node?: { Check_In__c?: { value?: string | null } | null, Check_Out__c?: { value?: string | null } | null } | null } | null> | null } | null } | null } | null> | null } | null } } };
