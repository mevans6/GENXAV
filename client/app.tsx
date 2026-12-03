import React from 'react';
import {createRoot} from 'react-dom/client';
import IntakeForm from './intake-form';
import {ConsultationInvitation} from './consultation-invitation';
import {CheckoutComplete} from './checkout-complete';
import Ticket from './ticket';
async function start() {
const path=location.pathname;
let component;
if(path==='/consulting/admin') {
 const {Admin, adminRecovery}=await import('./admin');
 component=<Admin recovery={adminRecovery()}/>;
}
else if(path.startsWith('/consulting/invitation/')) component=<ConsultationInvitation id={path.split('/').at(-1)!}/>;
else if(path.startsWith('/consulting/ticket/')) component=<Ticket/>;
else if(path==='/consulting/complete')component=<CheckoutComplete/>;
else component=<IntakeForm/>;
createRoot(document.getElementById('consulting-app')!).render(component);
}
start().catch(() => {
 const root=document.getElementById('consulting-app');
 if(root) root.textContent='This page could not load. Please refresh and try again.';
});
